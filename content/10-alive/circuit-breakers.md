---
title: "Circuit breakers: stop asking for a while"
key: Breaker
lead: A part that has failed ten times in a row will most likely fail the eleventh time. Stop asking it. You answer faster, and it gets the quiet that it needs to recover.
hook: "The safety switch in the cellar: when something is wrong on the line, it switches off by itself, and the rest of the house keeps its light."
roots: failure
links: "timeouts: each failed call costs you the whole wait; retries: help with a short failure, while a breaker helps with a long one; mutex: the state of the breaker is shared by all goroutines; fakes: time as a parameter makes it testable"
terms: "circuit breaker = a guard around a call that stops calling after many failures; closed = calls go through; open = calls are refused at once; half-open = one trial call may go through; cascading failure = one broken part pulls down the parts that wait for it"
docs: "Circuit Breaker, Martin Fowler | https://martinfowler.com/bliki/CircuitBreaker.html"
---
```scene alt="A house. The washing machine in one room makes sparks, and its switch in the fuse box is off. In the other room, Om reads under a lamp that is on."
path('M20 82L160 22L300 82V204H20Z',{fill:'w'}); line(160,82,160,204); line(20,82,300,82); ground(204); box(46,146,54,58,'',{fill:'s'}); ring(73,178,16,16,{fill:'w'}); spark(112,152,12); person(248,202,{who:'om',look:'l',mood:'happy',pose:'read',k:.92}); line(200,82,200,104); path('M186 118L194 104H206L214 118Z',{fill:'y'}); box(120,96,34,56,'',{fill:'w',r:3}); box(126,103,22,18,'',{fill:'r',r:2}); box(126,127,22,18,'',{fill:'g',r:2}); text(74,112,'off',{size:15}); arrow([88,108],[118,110],{c:'soft',head:7}); arrow([156,136],[196,98],{c:'dim',head:0,bend:.2}); text(220,101,'on',{size:15}); text(137,72,'fuse box',{size:14,c:'soft'})
```

::: why
A broken neighbour costs you more than a missing answer. Each call waits until its [timeout](@timeouts), and while it waits it holds a goroutine and a connection. So your own program fills up, and then even pages that do not need the neighbour are slow. The failure climbs from one service to the next. Meanwhile the neighbour tries to start again, and all the waiting callers throw themselves on it. Both sides need the same thing: for a while, nobody should ask.
:::

## Fail fast | stop asking | a quick no is better than a slow no

Compare the two for a neighbour that is down. Your page has 50 requests in a second, and the timeout is 2 seconds. By [Little's law](@littles-law):

```go run
perSecond := 50.0
fmt.Println("each waits 2 s:    ", perSecond*2, "requests stand inside")
fmt.Println("refused after 1 ms:", perSecond*0.001, "requests stand inside")
```

The person gets no price in either case. In the first case, everybody else suffers too.

## Three states | closed, open, trial | closed: pass; open: refuse; half-open: one try

The name comes from electricity, so the words are the other way round than you may expect. A **closed** circuit lets the current through.

```scene w=640 h=200 alt="Three boxes. Closed goes to open after many failures. Open goes to half-open after a pause. Half-open goes back to closed when the trial works and back to open when it fails." cap="The breaker opens by itself, and it closes by itself."
box(30,72,150,58,'closed\ncalls go through',{fill:'g',size:15}); box(262,72,130,58,'open\nrefuse at once',{fill:'r',size:15}); box(474,72,140,58,'half-open\none trial',{fill:'y',size:15}); arrow([184,100],[258,100]); text(222,66,'many\nfailures',{size:13.5}); arrow([396,92],[470,92]); text(433,80,'pause over',{size:13.5}); arrow([478,134],[392,134],{bend:-.28}); text(434,170,'trial fails',{size:13.5}); arrow([544,68],[106,68],{bend:.13}); text(326,20,'trial works',{size:13.5})
```

```go plain file=breaker.go hl=22-28
package main

import (
	"sync"
	"time"
)

type Breaker struct {
	Limit int           // failures in a row before it opens
	Pause time.Duration // how long it stays open

	mu    sync.Mutex
	fails int
	until time.Time // open until this moment
	trial bool      // a trial call is on its way
}

// Allow says whether a call may go out now.
func (b *Breaker) Allow(now time.Time) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.fails < b.Limit {
		return true // closed
	}
	if now.Before(b.until) || b.trial {
		return false // open, or somebody else is already trying
	}
	b.trial = true // half-open: you are the one trial
	return true
}

// Report tells the breaker how the call went.
func (b *Breaker) Report(ok bool, now time.Time) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.trial = false
	if ok {
		b.fails = 0
		return
	}
	b.fails++
	if b.fails >= b.Limit {
		b.until = now.Add(b.Pause)
	}
}
```

The time comes in as a parameter. A breaker that calls `time.Now()` itself can only be tested by waiting.

One thing is left out here. A call that began before the breaker opened may report late, in the middle of the trial. A full version gives each period a number and ignores reports from an older one.

## Test it without waiting | time as a value | the test moves the clock by hand

```go test with=breaker.go args="-v"
func TestBreaker(t *testing.T) {
	now := time.Date(2027, 1, 4, 12, 0, 0, 0, time.UTC)
	b := &Breaker{Limit: 3, Pause: 10 * time.Second}

	for range 3 {
		if !b.Allow(now) {
			t.Fatal("closed: must let the call through")
		}
		b.Report(false, now)
	}
	if b.Allow(now.Add(9 * time.Second)) {
		t.Error("open: must refuse")
	}

	now = now.Add(10 * time.Second)
	if !b.Allow(now) {
		t.Error("half-open: the first one may try")
	}
	if b.Allow(now) {
		t.Error("half-open: the second one must wait for the trial")
	}
	b.Report(true, now)
	if !b.Allow(now) || !b.Allow(now) {
		t.Error("the trial worked: everybody may go")
	}
}
```

Ten seconds passed in the test, and nobody waited for them.

## What do you say instead? | plan B | old copy, less on the page, or a clear no

An open breaker gives you the answer "no" in a microsecond. What the person sees is your decision:

- **An older copy.** The price from [the cache](@caching), ten minutes old, may be better than none.
- **A smaller page.** The shop without "other people also bought" is still a shop.
- **A clear no.** For a payment there is no plan B. Say so at once: 503, and when to come back.

Write plan B on a quiet day, and try it. Code that runs only when things are broken is usually broken too.

::: trap Not every error is a failure of the neighbour
A visitor asks for a product that does not exist, and the neighbour says 404. If your code counts this as a failure, three wrong links in a row open the breaker for everybody. Count what says that the **service** is ill: timeouts, refused connections, 5xx. A 404 means that it works very well.
:::

::: predict One breaker for all
Your program talks to a price service and to a mail service, and both go through the same `Breaker`. The mail service dies. What happens to the prices?
---
The failures of the mail service open the breaker, and then the prices are refused too, although they work. Use one breaker for each thing that can fail on its own. If a service has several machines behind one name, the balancer usually looks after the single machine, and the breaker after the whole.
:::

::: exercise Wrap the call
Write `Do(b *Breaker, now func() time.Time, call func() error) error`. It asks the breaker, makes the call, reports the result, and returns an error of its own type, `openError`, if the breaker refuses. Show that the sixth call never reaches the service.
---
```go run with=breaker.go
type openError struct{}

func (openError) Error() string { return "breaker is open" }

func Do(b *Breaker, now func() time.Time, call func() error) error {
	if !b.Allow(now()) {
		return openError{}
	}
	err := call()
	b.Report(err == nil, now())
	return err
}

b := &Breaker{Limit: 5, Pause: time.Minute}
reached := 0
for i := range 7 {
	err := Do(b, time.Now, func() error {
		reached++
		return errors.New("timeout")
	})
	fmt.Println("call", i+1, err)
}
fmt.Println("reached the service:", reached)
```

If `call` can panic, report the failure in a `defer`. Otherwise a trial that panics never reports, and the breaker never lets anybody through again.
:::

::: quiz What is the difference between a retry and a circuit breaker?
- [ ] None, both try again after an error
- [ ] A retry is for reading and a breaker is for writing
- [x] A retry hopes that the failure is over soon, a breaker accepts that it is not
---
They work together. The retry carries you over a short failure. When the retries fail as well, again and again, the breaker ends the asking for a while.
:::
