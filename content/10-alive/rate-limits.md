---
title: "Rate limits: so much and no more"
key: Rate limit
lead: One client with a wrong loop can take the whole server from all the others. Give each client a number of tokens that fill up slowly. Whoever has none must wait, and is told for how long.
hook: "Each guest gets a cup that fills drop by drop. You may drink it in one gulp, but then you wait for the drops."
roots: many, trust
links: "littles-law: why a full server helps nobody; stateless: a counter in one server counts only what that server sees; retries: how a good client answers a 429; mutex: the bucket is shared by many goroutines"
terms: "rate limit = how many requests one client may make in a time; token bucket = a store of tokens that fills at a fixed rate and has a maximum; burst = many requests in a short moment; load shedding = refusing some work so that the rest is done well"
docs: "429 Too Many Requests, RFC 6585 | https://www.rfc-editor.org/rfc/rfc6585.html; Package rate | https://pkg.go.dev/golang.org/x/time/rate; Handling Overload, Google SRE | https://sre.google/sre-book/handling-overload/"
---
```scene alt="A tap drips coins into a bucket. Ravi has taken all the coins and stands in front of an empty bucket. Asha has a bucket with three coins and takes one."
ground(204); const tap=(x)=>{path(`M${x-26} 26H${x+4}V42H${x-6}V36H${x-26}Z`,{fill:'s'}); dot(x-1,58,4,'k'); ring(x-1,76,5,5,{fill:'y'})}; const buck=(x)=>path(`M${x-26} 118L${x-19} 168H${x+19}L${x+26} 118Z`,{fill:'w'}); box(76,168,60,36,'',{fill:'s',r:2}); box(222,168,60,36,'',{fill:'s',r:2}); tap(106); tap(252); buck(106); buck(252); for(const [x,y] of [[242,158],[258,158],[250,145]]) ring(x,y,7,7,{fill:'y'}); const r=person(40,202,{who:'ravi',look:'r',mood:'sad',pose:'shrug'}); const a=person(194,202,{who:'asha',look:'l',mood:'happy',pose:'up',k:.98}); ring(a.hr[0],a.hr[1]-9,7,7,{fill:'y'}); text(106,142,'empty',{size:13.5,c:'r'})
```

::: why
Your server can do a certain amount of work in a second, and all clients share it. Nothing in HTTP keeps one of them from taking everything. It need not even be an attack: a loop without a pause in somebody's script is enough. You do not know who is asking, but you can count. And if more work comes in than you can do, some of it **will** fail. The only question is whether you choose which part, early and politely, or whether everything becomes slow for everybody.
:::

## Tokens that fill up slowly | token bucket | fills at a rate, never above its size

A bucket holds up to `size` tokens and gets `rate` new ones in each second. One request costs one token. No token, no request. So short bursts are allowed, and over a long time nobody gets more than the rate.

You need no timer that drops tokens in. When a request comes, compute how many would have fallen since the last one:

```go run type hl=10-11
type Bucket struct {
	rate, size float64
	tokens     float64
	last       time.Time
}

func (b *Bucket) Take(now time.Time) bool {
	if now.After(b.last) {
		passed := now.Sub(b.last).Seconds()
		b.tokens = min(b.size, b.tokens+passed*b.rate)
		b.last = now
	}
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

noon := time.Date(2027, 1, 4, 12, 0, 0, 0, time.UTC)
b := &Bucket{rate: 2, size: 5, tokens: 5, last: noon}
try := func(after time.Duration, n int) {
	ok := 0
	for range n {
		if b.Take(noon.Add(after)) {
			ok++
		}
	}
	fmt.Printf("after %-4v %d asked, %d allowed\n", after, n, ok)
}
try(0, 8)
try(1*time.Second, 8)
try(time.Hour, 8)
```

Eight at once: five pass, the bucket is empty. One second later, two have fallen in. After an hour of quiet there are five again and not 7200, because the bucket has a rim.

::: sim bucket Spend the tokens
Click fast, then wait. Change how large the bucket is and how fast it fills.
:::

## Say how long to wait | 429, Retry-After | tell the client when to come back

`429 Too Many Requests` means: it is you, not the server. `Retry-After` says in how many seconds it makes sense to try again. A good client [obeys it](@retries).

Each client has its own bucket. The key should be the account, if you know it. An IP address can be shared by a whole school, and one person can have many of them.

```go run hl=20,22,33,34
type Bucket struct {
	tokens float64
	last   time.Time
}

type Limiter struct {
	mu         sync.Mutex
	rate, size float64
	clients    map[string]*Bucket
}

func (l *Limiter) Take(who string, now time.Time) (wait time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	b, ok := l.clients[who]
	if !ok {
		b = &Bucket{tokens: l.size, last: now}
		l.clients[who] = b
	}
	b.tokens = min(l.size, b.tokens+now.Sub(b.last).Seconds()*l.rate)
	b.last = now
	if b.tokens < 1 {
		return time.Duration((1 - b.tokens) / l.rate * float64(time.Second))
	}
	b.tokens--
	return 0
}

func (l *Limiter) Wrap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if wait := l.Take(r.Header.Get("X-User"), time.Now()); wait > 0 {
			s := int(math.Ceil(wait.Seconds()))
			w.Header().Set("Retry-After", strconv.Itoa(s))
			http.Error(w, "slow down", http.StatusTooManyRequests)
			return
		}
		next.ServeHTTP(w, r)
	})
}

l := &Limiter{rate: 0.1, size: 2, clients: map[string]*Bucket{}}
h := l.Wrap(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
for _, who := range []string{"ravi", "ravi", "ravi", "asha"} {
	r := httptest.NewRequest("GET", "/", nil)
	r.Header.Set("X-User", who) // a real server takes this from the session
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	fmt.Println(who, w.Code, w.Header().Get("Retry-After"))
}
```

Ravi has used both tokens, and Asha is not affected. Two things are missing for a real server: old buckets must be thrown out, or the map grows for ever, and with [several copies](@stateless) the counters must live in a shared store. For one process there is a ready package, `golang.org/x/time/rate`.

## Protect the whole | load shedding | full? refuse the least important first

A limit for each client does not help when a thousand honest clients come at once. So a server also needs a limit for **itself**: how many requests may be inside at the same time. A channel with room for that many is enough.

```go run hl=4-9
room := make(chan struct{}, 2) // two may be inside
serve := func(w http.ResponseWriter, r *http.Request) {
	select {
	case room <- struct{}{}:
		defer func() { <-room }()
	default: // full
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	time.Sleep(200 * time.Millisecond) // the work
}

var ok, refused atomic.Int64
var wg sync.WaitGroup
for range 10 {
	wg.Go(func() {
		w := httptest.NewRecorder()
		serve(w, httptest.NewRequest("GET", "/", nil))
		if w.Code == 200 {
			ok.Add(1)
		} else {
			refused.Add(1)
		}
	})
}
wg.Wait()
fmt.Println("served", ok.Load(), "refused", refused.Load())
```

Two people get a good answer, eight get a quick 503. Without the limit, all ten would compete for the same machine, and near the edge nobody gets an answer in time. This is called **load shedding**. If you must refuse, refuse what matters least: the report for the statistics before the payment.

::: trap Count per minute
The short version is a counter that goes back to zero at each full minute. Limit: 100 in a minute.

```go run
count := map[int]int{}
allow := func(at time.Duration) bool {
	minute := int(at / time.Minute)
	count[minute]++
	return count[minute] <= 100
}
ok := 0
for range 150 {
	if allow(59 * time.Second) {
		ok++
	}
	if allow(61 * time.Second) {
		ok++
	}
}
fmt.Println("allowed within 2 seconds:", ok)
```

Whoever knows the border gets double the limit in two seconds. The token bucket has no border.
:::

::: predict The full bucket
A client has a bucket of size 10 that gets 5 tokens in a second. It was quiet for an hour. Now it sends 100 requests in one instant, and after that one every 100 ms. How many get through?
---
Ten at once, and the other 90 are refused. After that, tokens come at 5 in a second and requests at 10 in a second, so every second one gets through. The size decides the burst, and the rate decides everything after it.
:::

::: exercise Big requests cost more
A search costs as much as ten normal requests. Change `Take` so that it takes the price of the request. A request that is refused must cost nothing.
---
```go run hl=10
type Bucket struct {
	rate, size, tokens float64
	last               time.Time
}

func (b *Bucket) Take(now time.Time, price float64) bool {
	passed := now.Sub(b.last).Seconds()
	b.tokens = min(b.size, b.tokens+passed*b.rate)
	b.last = now
	if b.tokens < price {
		return false
	}
	b.tokens -= price
	return true
}

now := time.Date(2027, 1, 4, 12, 0, 0, 0, time.UTC)
b := &Bucket{rate: 1, size: 20, tokens: 20, last: now}
fmt.Println(b.Take(now, 10), b.Take(now, 10), b.Take(now, 1))
fmt.Println(b.Take(now.Add(5*time.Second), 10))
fmt.Println(b.Take(now.Add(10*time.Second), 10))
```

A price above the size can never be paid. Check that when you set the numbers.
:::

::: quiz What does the size of a token bucket decide?
- [ ] How many requests are allowed over a whole day
- [x] How many requests may come in one burst
- [ ] How many clients the server can remember
---
Over a long time only the rate counts. The size says how much unused time a client may save up and spend at once.
:::
