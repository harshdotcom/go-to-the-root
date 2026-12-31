---
title: "Load balancing: who takes the next one?"
key: Balancer
lead: Several copies need someone at the door who sends each request to one of them. Taking turns sounds fair, but requests are not equal. A look at who is busy makes a great difference.
hook: "At the supermarket you do not take turns with the tills: you look at two and join the shorter line."
roots: many, failure
links: "stateless: only equal copies can be balanced; littles-law: why a long line at one till hurts so much; scheduler: Go shares goroutines among threads, and lets an idle thread steal work; graceful-shutdown: how a copy says that it wants no more"
terms: "load balancer = a program that hands each request to one of several servers; round robin = each in turn; least connections = the one with the fewest requests in progress; health check = a regular question to a server: can you take work?"
docs: "Using nginx as HTTP load balancer | https://nginx.org/en/docs/http/load_balancing.html; The Power of Two Random Choices, a survey | https://www.eecs.harvard.edu/~michaelm/postscripts/handbook2001.pdf"
---
```scene alt="Meera with a basket looks at two tills. At one stand three people with full carts, at the other only one. She goes to the shorter line."
ground(204); box(222,34,86,34,'till 1',{fill:'w'}); box(222,112,86,34,'till 2',{fill:'y'}); for(const [x,y] of [[206,52],[182,52],[158,52]]){ring(x,y-8,7,7,{fill:'r'}); path(`M${x} ${y}V${y+14}M${x} ${y+14}L${x-5} ${y+24}M${x} ${y+14}L${x+5} ${y+24}`)} ring(206,122,7,7,{fill:'g'}); path('M206 129V144M206 144L201 154M206 144L211 154'); const m=person(56,202,{who:'meera',look:'r',mood:'think',pose:'point'}); arrow([104,122],[186,134],{sw:3}); arrow([90,82],[140,62],{c:'dim',dash:true}); text(264,186,'look at two',{size:14})
```

::: why
[Copies](@stateless) are only useful if the work reaches them. The people outside know one name and one address, so something at that address has to choose. It cannot know how long a request will take before it is done. What it can see is how much each server has in its hands now. A choice that ignores this sends new work to a server that is stuck, and a server that is stuck gets [slow very quickly](@littles-law).
:::

## One address in front | a proxy | takes the request, hands it on

A load balancer is a server that is also a client. It takes your request, sends it to one copy, and gives you the answer back. Go has the difficult part ready, in `httputil.ReverseProxy`.

```go run hl=28-29
package main

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"sync/atomic"
)

func main() {
	var backends []*url.URL
	for i := range 3 {
		s := httptest.NewServer(http.HandlerFunc(
			func(w http.ResponseWriter, r *http.Request) {
				fmt.Fprintf(w, "copy %d answers %s", i, r.URL.Path)
			}))
		defer s.Close()
		u, _ := url.Parse(s.URL)
		backends = append(backends, u)
	}

	var turn atomic.Uint64
	proxy := &httputil.ReverseProxy{
		Rewrite: func(p *httputil.ProxyRequest) {
			n := turn.Add(1) - 1
			p.SetURL(backends[n%uint64(len(backends))])
		},
	}
	front := httptest.NewServer(proxy)
	defer front.Close()

	for _, path := range []string{"/a", "/b", "/c", "/d"} {
		res, _ := http.Get(front.URL + path)
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		fmt.Println(string(body))
	}
}
```

This rule is called **round robin**: each in turn. It needs no knowledge about the servers. With equal requests it is a good rule.

## Turns are fair, work is not | look before you send | fewest in progress goes first

Now let 1 request in 20 be heavy: 200 ms instead of 10. Four servers work on one request at a time each. The simulation counts how long people wait before their work begins.

```go run hl=22
type Farm [4][]float64 // for each server: when each of its requests ends

// load forgets what is finished and says how many are in progress.
func (f *Farm) load(s int, now float64) int {
	for len(f[s]) > 0 && f[s][0] <= now {
		f[s] = f[s][1:]
	}
	return len(f[s])
}

func run(pick func(f *Farm, i int, now float64) int) (avg, p99 float64) {
	r := rand.New(rand.NewPCG(1, 2))
	var f Farm
	var waits []float64
	now, sum := 0.0, 0.0
	for i := range 200_000 {
		now += r.ExpFloat64() * 6.5 // one request each 6.5 ms
		work := 10.0
		if r.IntN(20) == 0 {
			work = 200
		}
		s := pick(&f, i, now)
		start := now
		if f.load(s, now) > 0 {
			// it begins when the last one before it ends
			start = f[s][len(f[s])-1]
		}
		f[s] = append(f[s], start+work)
		waits = append(waits, start-now)
		sum += start - now
	}
	slices.Sort(waits)
	return sum / float64(len(waits)), waits[len(waits)*99/100]
}

r := rand.New(rand.NewPCG(3, 4))
show := func(name string, pick func(f *Farm, i int, now float64) int) {
	avg, p99 := run(pick)
	fmt.Printf("%-18s average wait %3.0f ms, p99 %4.0f ms\n", name, avg, p99)
}
show("random", func(f *Farm, i int, now float64) int { return r.IntN(4) })
show("round robin", func(f *Farm, i int, now float64) int { return i % 4 })
show("best of two", func(f *Farm, i int, now float64) int {
	a, b := r.IntN(4), r.IntN(4)
	if f.load(b, now) < f.load(a, now) {
		return b
	}
	return a
})
show("least in progress", func(f *Farm, i int, now float64) int {
	best := 0
	for s := range f {
		if f.load(s, now) < f.load(best, now) {
			best = s
		}
	}
	return best
})
```

Turns are only a little better than throwing dice. Looking at who is busy makes the average wait two to four times shorter.

::: sim balancer Who gets the next request?
Send requests of different size, and change the rule. Watch one server drown while another has nothing to do.
:::

## Look at two, not at all | two choices | pick two at random, take the freer

"Best of two" looked at only two servers and got most of the gain. With four servers you may as well look at all of them. It matters when there are hundreds, and when there are **several balancers**.

Each balancer knows only what it sent itself. If all of them look at the same old list, they all find the same "best" server, and all send their next request there. Choosing two at random spreads them out, and comparing those two avoids the worst one. nginx has this rule too: `random two least_conn`.

## Do not send to the dead | health checks | ask often, skip who fails

A server that fails quickly has the fewest requests in progress. So "least in progress" loves a broken server. The balancer has to ask, again and again: can you take work?

```go run
type Server struct {
	name    string
	url     string
	healthy bool
}

func check(c *http.Client, servers []*Server) {
	for _, s := range servers {
		res, err := c.Get(s.url + "/ready")
		s.healthy = err == nil && res.StatusCode == 200
		if err == nil {
			res.Body.Close()
		}
		fmt.Printf("%s healthy=%v  ", s.name, s.healthy)
	}
	fmt.Println()
}

ok := func(w http.ResponseWriter, r *http.Request) {}
a := httptest.NewServer(http.HandlerFunc(ok))
b := httptest.NewServer(http.HandlerFunc(ok))
servers := []*Server{{"a", a.URL, false}, {"b", b.URL, false}}
client := &http.Client{Timeout: time.Second}

check(client, servers)
b.Close() // the machine goes away
check(client, servers)
```

A real balancer checks every few seconds, wants two or three failures in a row before it gives up on a server, and lets it back in after some good answers. Between two checks, requests still go to the dead server. So the caller also needs [a timeout and a second try](@retries).

::: trap The health check that asks too much
If `/ready` also tests the shared database, then one short database problem makes **all** copies report "not healthy" at the same moment. The balancer now has nobody to send to, and even the pages that need no database are gone. Let each copy speak about itself. Decide on purpose what should happen when nobody is healthy.
:::

::: predict One slow copy
Three copies, round robin. Copy 2 has a full disk and needs 2 seconds for each answer, where the others need 20 ms. The health check still gets its 200. What do the visitors see?
---
Every third request takes 2 seconds, so a person who makes a few of them meets the slow copy almost surely. With "least in progress", copy 2 holds each request a hundred times longer, so it is nearly always busy. It gets few new ones, and only few people notice.
:::

::: exercise Skip the sick
Write `next(healthy []bool, turn int) (int, bool)`. It returns the index of the next healthy server at or after `turn`, going round. The second result is false if there is none.
---
```go run
func next(healthy []bool, turn int) (int, bool) {
	for i := range healthy {
		s := (turn + i) % len(healthy)
		if healthy[s] {
			return s, true
		}
	}
	return 0, false
}

fmt.Println(next([]bool{true, false, true}, 1))
fmt.Println(next([]bool{true, false, false}, 5))
fmt.Println(next([]bool{false, false}, 0))
```

Look at what happens to the server after a sick one: it gets its own turns and those of its neighbour. Counting requests in progress avoids that.
:::

::: quiz Why can "fewest requests in progress" be a dangerous rule on its own?
- [ ] It needs too much memory for the counters
- [ ] It always sends work to the first server
- [x] A server that fails at once always looks free
---
A broken server answers with an error in a millisecond, so nothing is ever in progress there. Without health checks it attracts the traffic of all the others.
:::
