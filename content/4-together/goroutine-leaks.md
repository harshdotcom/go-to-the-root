---
title: "Leaks: goroutines that wait for ever"
key: Leak
lead: A goroutine ends when its function returns. Nobody can end it from outside, except by ending the whole program. If it waits for something that never comes, it stays, with all the memory it holds. Such leaks are quiet, and Go 1.27 can find many of them.
hook: "The bus line was closed last year. Dev is still waiting."
roots: many, failure
links: "channels: most leaks are a send or a receive without a partner; context: the usual way to tell a goroutine that it can go; garbage-collector: it does not collect a goroutine that waits; profiling: the leak profile is one of several; metrics-traces: a number of goroutines that only grows is a warning"
terms: "goroutine leak = a goroutine that can never end, because what it waits for will never come; leak profile = a report of all goroutines that the runtime can prove to be stuck for ever"
docs: "Go 1.27 release notes | https://go.dev/doc/go1.27; Package runtime/pprof | https://pkg.go.dev/runtime/pprof; Code review comments: Goroutine lifetimes | https://go.dev/wiki/CodeReviewComments#goroutine-lifetimes"
---
```scene alt="Dev sleeps standing at an old bus stop. A spider web hangs on the sign, and grass grows around his shoes. The timetable is crossed out."
ground(204); line(214,204,214,50,{sw:3}); box(184,30,60,32,'BUS',{fill:'y',size:16}); box(192,90,44,48,'',{fill:'w'}); for (const y of [102,114,126]) line(199,y,229,y,{c:'dim'}); cross(214,114,15); path('M244 46L292 30M244 46L286 70M244 46L296 50M262 40Q258 48 264 55M276 35Q270 50 277 65',{c:'dim'}); dot(277,51,3); person(118,202,{who:'dev',look:'r',mood:'asleep'}); for (const x of [84,92,100,132,140,150,204,224]) path(`M${x} 204Q${x-1} 194 ${x-5} 188M${x} 204Q${x+2} 196 ${x+5} 191`,{c:'g'})
```

::: why
Memory that nobody can reach is collected by the [garbage collector](@garbage-collector). A goroutine is different: it is not data, it is work in progress, and the runtime cannot throw away work. So a goroutine that waits for a message keeps its stack and everything that its variables point to. If the message never comes, that is for ever. One of them does no harm. One for each request, a thousand times an hour, fills the memory of a server in the end, days after the mistake was made.
:::

## Nobody comes to the meeting | stuck for ever | a send or receive without a partner

This function asks several servers and takes the first answer:

```go run hl=2,4
func first(ask ...func() string) string {
	answers := make(chan string)
	for _, f := range ask {
		go func() { answers <- f() }()
	}
	return <-answers
}

fast := func() string { return "fast" }
slow := func() string {
	time.Sleep(10 * time.Millisecond)
	return "slow"
}

for range 100 {
	first(fast, slow, slow)
}
time.Sleep(50 * time.Millisecond)
fmt.Println("still there:", runtime.NumGoroutine()-1)
```

The answers are all right. But each call takes **one** answer, and the two slower goroutines stand at an unbuffered channel for ever. No error, no message, 200 goroutines more.

## Three ways to get one | the usual three | early return, no close, no signal

1. **An early return.** Somebody stops reading, and the senders are left alone, as above.
2. **A missing close.** A worker runs `for job := range jobs`, and nobody ever [closes](@channels) `jobs`.
3. **A loop with no way out.** A goroutine that does something every minute, with nothing that tells it to stop.

There is a cure for each. For the first, enough room: with `make(chan string, len(ask))` every sender can put down its answer and go home, and the channel is collected with it. For the second, `defer close(jobs)` in the sender. For the third, a [context](@context):

```go run type hl=6-7
func remind(ctx context.Context, every time.Duration, do func()) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			do()
		}
	}
}

ctx, cancel := context.WithCancel(context.Background())
var wg sync.WaitGroup
wg.Go(func() { remind(ctx, 5*time.Millisecond, func() {}) })
time.Sleep(20 * time.Millisecond)
cancel()
wg.Wait()
fmt.Println("left:", runtime.NumGoroutine()-1)
```

A `time.Ticker` sends the time on its channel `C` again and again.

## Let Go find them | goroutineleak | a profile of all that are stuck

Since Go 1.27 the runtime can tell you. If a goroutine waits at a channel or a lock, and no goroutine that could still run can reach that channel or lock, then nobody can ever wake it. The garbage collector already knows how to find what can be reached, so it is used for this search.

```go run vary hl=25,27
package main

import (
	"fmt"
	"os"
	"runtime/pprof"
	"time"
)

func first(ask ...func() string) string {
	answers := make(chan string)
	for _, f := range ask {
		go func() { answers <- f() }()
	}
	return <-answers
}

func main() {
	fast := func() string { return "fast" }
	for range 100 {
		first(fast, fast, fast)
	}
	time.Sleep(50 * time.Millisecond)

	leaks := pprof.Lookup("goroutineleak")
	fmt.Println("the leak profile:")
	leaks.WriteTo(os.Stdout, 1)
}
```

200 goroutines, all at the same line, and the line is named. A running server can offer the same report at `/debug/pprof/goroutineleak`, with the package `net/http/pprof`.

What it reports is truly stuck. But it does not find everything: if the channel is in a global variable, or in a goroutine that is still running, somebody *could* use it, so the runtime must say nothing.

## Know how it ends | how does it end? | answer it before you write go

::: idea The question before every go
When does this goroutine end? Who tells it? Who waits for it?
:::

If you cannot answer in one sentence each, do not start it yet. The best place is a function that starts goroutines **and** waits for them before it returns, with a [WaitGroup or an errgroup](@waiting). Then no goroutine lives longer than the call, and the caller does not even need to know that there were any.

::: trap The timeout that leaks
```go run hl=2
func ask(work func() int) (int, error) {
	answer := make(chan int) // no room
	go func() { answer <- work() }()
	select {
	case n := <-answer:
		return n, nil
	case <-time.After(10 * time.Millisecond):
		return 0, errors.New("took too long")
	}
}

slow := func() int { time.Sleep(30 * time.Millisecond); return 1 }
for range 50 {
	ask(slow)
}
time.Sleep(100 * time.Millisecond)
fmt.Println("left behind:", runtime.NumGoroutine()-1)
```

The timeout protects the caller, and each time leaves a goroutine that cannot put down its answer. It leaks most when the other side is slow, which is the worst moment. Room for one answer repairs it: `make(chan int, 1)`.
:::

::: predict Does this one leak?
```go run
func numbers() <-chan int {
	ch := make(chan int)
	go func() {
		defer close(ch)
		for n := range 1000 {
			ch <- n
		}
	}()
	return ch
}

for n := range numbers() {
	if n == 3 {
		break
	}
}
time.Sleep(20 * time.Millisecond)
fmt.Println("left:", runtime.NumGoroutine()-1)
```
---
Yes. The `close` is there, but the goroutine never reaches it. After `break`, nobody receives, and it waits at the number 4. An [iterator](@iterators) does not have this problem, because it runs in the goroutine of the loop and learns about the `break`. If you need a channel, give `numbers` a context.
:::

::: exercise Repair numbers
Give the function `numbers` from above a context, so that the caller can end it. Show that no goroutine is left.
---
```go run
func numbers(ctx context.Context) <-chan int {
	ch := make(chan int)
	go func() {
		defer close(ch)
		for n := range 1000 {
			select {
			case ch <- n:
			case <-ctx.Done():
				return
			}
		}
	}()
	return ch
}

ctx, cancel := context.WithCancel(context.Background())
for n := range numbers(ctx) {
	if n == 3 {
		break
	}
}
cancel()
time.Sleep(20 * time.Millisecond)
fmt.Println("left:", runtime.NumGoroutine()-1)
```

Every send that might not find a partner stands in a `select` with `ctx.Done()`.
:::

::: quiz Why does the garbage collector not remove a goroutine that waits for ever?
- [x] Because it is unfinished work, not unreachable data
- [ ] Because goroutines live outside of the memory it knows
- [ ] It does, but only after some minutes
---
Its deferred calls and the rest of its function have not run, and the language never says that they may be left out. Go 1.27 reports such goroutines, and it leaves them where they are. The repair is yours.
:::
