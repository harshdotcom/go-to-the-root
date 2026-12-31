---
title: "Retries: come back, but not all at once"
key: Retry
lead: Many failures last only a moment, and a second try succeeds. But if everybody tries again at the same instant, the tries themselves become the failure. Wait longer each time, wait a random time, and stop.
hook: "The door is stuck for a moment. If all push again on the count of three, it stays stuck. If each waits a little, by chance, they all get in."
roots: failure, many
links: "idempotency: makes a second try safe; at-least-once: a queue does the retries for you; timeouts: each try needs an end; benchmarks: chance is also a tool, as long as you fix the seed in a test"
terms: "retry = trying the same request again; exponential backoff = waiting twice as long after each failure; jitter = a random part in the waiting time; retry storm = so many second tries that the service cannot recover"
docs: "Exponential Backoff And Jitter | https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/; Timeouts, retries, and backoff with jitter | https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter; Handling Overload, Google SRE | https://sre.google/sre-book/handling-overload/"
---
```scene alt="Above, four people push into one door at the same moment and are stuck. Below, four people come to the door one after the other, with uneven gaps."
line(10,104,310,104,{c:'dim'}); line(10,214,310,214,{c:'dim'}); door(284,104,{w:32,h:66}); door(284,214,{w:32,h:66,open:true}); [['ravi',182],['zoya',203],['dev',224],['tara',246]].forEach(([w,x])=>person(x,103,{who:w,k:.5,look:'r',mood:'angry',pose:'give'})); spark(264,60,10); [['ravi',56],['zoya',126],['dev',158],['tara',228]].forEach(([w,x])=>person(x,213,{who:w,k:.5,look:'r',mood:'happy',walk:true})); text(76,48,'all at once',{size:15}); text(76,68,'1, 2, 3, push!',{size:14,c:'soft'}); text(76,134,'each by chance',{size:15})
```

::: why
Networks drop packets, a server restarts, a lock is held for a moment. Such failures go away by themselves, and the cheapest repair is to ask again. But a service that fails because it has **too much** to do needs less work, and a retry is more work. So the same act helps in one case and does harm in the other, and from outside you cannot tell which case it is. A good retry must therefore be right in both: it helps against a short failure and stays small against overload.
:::

## Ask again only if it can help | which errors | passing error, and safe to repeat

Two questions before every second try.

**Can it be different next time?** A refused connection, a [timeout](@timeouts), a 503: perhaps. A 400 or a 404: no, you will get the same answer.

**Is it safe to do twice?** A GET, yes. A POST that pays, only with an [idempotency key](@idempotency).

```go run type
func again(method string, status int, hasKey bool) bool {
	safe := hasKey || method == "GET" || method == "PUT" || method == "DELETE"
	switch status {
	case 429, 502, 503, 504:
		return safe
	}
	return false
}

fmt.Println("GET  503         ", again("GET", 503, false))
fmt.Println("GET  404         ", again("GET", 404, false))
fmt.Println("POST 503         ", again("POST", 503, false))
fmt.Println("POST 503 with key", again("POST", 503, true))
```

## Wait longer each time | backoff | double the pause, up to a limit

If the service needs a second to recover, ten tries within that second are ten times no use. Double the pause after each failure: 100 ms, 200, 400, 800. This is **exponential backoff**. Set an upper limit, so that nobody waits for an hour.

```go run hl=8,11
// Retry runs f until it works, the tries are used up, or ctx ends.
func Retry(ctx context.Context, tries int, f func() error) error {
	const base, most = 20 * time.Millisecond, 200 * time.Millisecond
	var err error
	for n := range tries {
		if n > 0 {
			// 20, 40, 80 ... but a random part of it: see below
			pause := rand.N(min(most, base<<min(n-1, 9)))
			select {
			case <-time.After(pause):
			case <-ctx.Done():
				return errors.Join(ctx.Err(), err)
			}
		}
		if err = f(); err == nil {
			return nil
		}
	}
	return fmt.Errorf("after %d tries: %w", tries, err)
}

calls := 0
err := Retry(context.Background(), 4, func() error {
	calls++
	if calls < 3 {
		return errors.New("busy")
	}
	return nil
})
fmt.Println("calls:", calls, "error:", err)
fmt.Println(Retry(context.Background(), 4, func() error {
	return errors.New("busy")
}))
```

It has three ends: success, too many tries, or no time left. A retry loop without the last two is a program that attacks its neighbour.

## Add chance | full jitter | wait a random time from 0 to the limit

A service fails for a moment, and 1000 clients see the error at the same instant. All wait for 100 ms. Then all come back, at the same instant. The backoff made the crowd come later, not smaller. A random time spreads it out. The strongest form is called **full jitter**: choose any time between zero and the pause.

```go run hl=18
// The service can do 40 requests in each 10 ms and refuses the rest.
func storm(jitter bool) (tries int, done int) {
	r := rand.New(rand.NewPCG(1, 2))
	// each slot is 10 ms long
	const slot = 10
	coming := map[int][]int{0: make([]int, 1000)} // slot -> tries so far
	left := 1000
	for t := 0; left > 0; t++ {
		for i, n := range coming[t] {
			tries++
			if i < 40 {
				left--
				done = (t + 1) * slot
				continue
			}
			wait := min(100<<n, 3200) // ms: 100, 200, 400 ...
			if jitter {
				wait = r.IntN(wait)
			}
			at := t + 1 + wait/slot
			coming[at] = append(coming[at], n+1)
		}
	}
	return tries, done
}

for _, jitter := range []bool{false, true} {
	tries, ms := storm(jitter)
	fmt.Printf("jitter %-5v: %5d tries, all done after %5d ms\n",
		jitter, tries, ms)
}
```

In the first run the crowd arrives together each time, 40 get through, and the service has nothing to do until the next wave. With chance, the same service finishes sooner with far fewer tries.

::: sim backoff When do they come back?
Choose no backoff, backoff, and backoff with jitter. Watch the waves reach the service.
:::

## Tries multiply | a budget | retry in one place, and only a small part

A request goes through three services, one below the other. Each one tries three times. The database below the last one is in trouble.

```go run
for layers := 1; layers <= 5; layers++ {
	calls := 1
	for range layers {
		calls *= 3
	}
	fmt.Printf("%d layers, 3 tries each: up to %3d calls below\n",
		layers, calls)
}
```

A service that has a bad moment gets many times its normal work. This is a **retry storm**, and it can keep a service down long after the first cause is gone. Three rules against it:

- Retry in **one** layer: the one directly above the part that fails. The others report the error.
- Keep a **budget**: if more than, say, 10 percent of all requests are retries, stop retrying. Google describes this number in its book on running services.
- If the answer has a `Retry-After`, do what it says.

::: trap A new wish for each try
The key for the payment is made inside the retry loop. Each try has a new key, so for the server each one is a new wish, and the customer pays three times. Make the key once, before the loop. The [same mistake](@idempotency) from the other side.
:::

::: predict Backoff without chance
All 500 phones of a company lose their connection when the router restarts. The app tries again after exactly 1, 2, 4 and 8 seconds. The server can take 100 logins in a second. What does it see?
---
500 at second 1, of which 400 fail, then 400 two seconds later, and so on. After the fourth try, 100 people are still outside. Between the waves the server sleeps. The pause is longer each time, but the crowd stays together. With full jitter the logins spread over the whole pause, and the last person is in much sooner.
:::

::: exercise Do what the server says
Write `pause(retryAfter string, n int) time.Duration`. If the header holds a number of seconds, use it. If not, use full jitter with a base of 100 ms and a limit of 5 s. A server that says "wait two hours" should not be believed: never wait longer than 30 s.
---
```go run
func pause(retryAfter string, n int) time.Duration {
	if s, err := strconv.Atoi(retryAfter); err == nil && s >= 0 {
		// compare first: a huge number would not fit after multiplying
		return time.Duration(min(s, 30)) * time.Second
	}
	limit := min(5*time.Second, 100*time.Millisecond<<min(n, 10))
	return rand.N(limit)
}

fmt.Println(pause("7", 0), pause("7200", 0))
fmt.Println(pause("", 0) < 100*time.Millisecond)
fmt.Println(pause("", 60) < 5*time.Second)
```

`Retry-After` may also be a date. This version then falls back to its own pause. The `min(n, 10)` keeps the shift small: a very large shift would push all bits out and leave zero, and `rand.N(0)` panics.
:::

::: quiz Why is a random waiting time better than an exact one?
- [ ] Random numbers make the average wait longer
- [x] Clients that failed together do not come back together
- [ ] The server can recognise honest clients by it
---
The error itself has put the clients in step. Chance breaks the step, so the same number of tries reaches the service as a stream and not as a wave.
:::
