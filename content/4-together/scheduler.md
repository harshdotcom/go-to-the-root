---
title: "The scheduler: who runs now?"
key: Scheduler
lead: Go shares out thousands of goroutines over a few threads. Three letters explain how. G is the work, M is the thread that does it, and P is the permission to run Go code.
hook: "The papers are the work, the clerk does it, and the desk is the place where it can be done. There are only as many desks as cores."
roots: many, bytes
links: "goroutines: why they are so cheap; why-concurrency: waiting costs no desk; containers: a CPU limit decides how many desks there are; http-server: one goroutine for each connection becomes possible; latency: a program that is held back by its limit answers late"
terms: "scheduler = the part of the Go runtime that decides which goroutine runs next, and where; G, M, P = goroutine, machine thread, and processor, the permission to run Go code; GOMAXPROCS = the number of Ps, so how many goroutines can run at the same moment; preemption = taking the turn away from a goroutine that has run for too long"
docs: "Runtime notes: Gs, Ms, Ps | https://go.dev/src/runtime/HACKING; Container-aware GOMAXPROCS | https://go.dev/blog/container-aware-gomaxprocs; Go 1.25 release notes | https://go.dev/doc/go1.25"
---
```scene alt="Mo, tagged M, sits at a desk, tagged P, and works on a sheet of paper, tagged G. A tall pile of sheets waits next to the desk."
ground(204); person(74,202,{who:'mo',look:'r',mood:'calm',hr:[116,140]}); box(104,152,116,9,'',{fill:'s',r:2}); line(114,161,114,204); line(210,161,210,204); path('M122 151L128 126H168L174 151Z',{fill:'y'}); text(149,145,'G',{mono:true,size:17,free:true}); for (let i=0;i<8;i++) box(240+(i%2)*3,190-i*12,54,12,'',{fill:i%3?'w':'y',r:1}); text(269,90,'G G G',{mono:true,size:15}); tag(74,52,'M'); tag(164,184,'P')
```

::: why
A machine has a few cores, and a core does one thing at a time. The operating system can share cores between threads, but each thread keeps a lot of memory, and a change from one to the next goes through the operating system. A server with fifty thousand connections would need fifty thousand threads, nearly all of them asleep. Go does the sharing itself, inside your program. It knows when a goroutine has to wait, and can put another one in its place at once.
:::

## Three letters | G, M, P | work, thread, permission to run

- **G** is a goroutine: its stack, and the place where it goes on.
- **M** is a *machine* thread. The operating system gives it time on a core.
- **P** is a *processor*: the permission to run Go code. Each P has its own line of Gs that are ready.

To run Go code, all three have to come together: an M holds a P and runs a G from its line. If the line of a P is empty, it looks into a line that all share, and else takes over half the line of another P. So the work spreads by itself.

```scene w=640 h=214 alt="Two Ps, each with a thread and a running goroutine, and each with a line of goroutines that are ready. On the right, many goroutines that wait for the network or a channel are parked without a thread." cap="Two Ps, so two goroutines run. Those that wait need neither an M nor a P."
const row=(y,n,g)=>{box(20,y,46,46,'M'+n,{mono:true,fill:'s'}); box(66,y,46,46,'P'+n,{mono:true,fill:'w'}); box(112,y,46,46,'G',{mono:true,fill:'y'}); cells(196,y+7,g,{cw:34,h:32}); }; row(44,1,['G','G','G']); row(120,2,['G','G']); text(135,34,'runs',{size:14}); text(247,34,'ready, in line',{size:14}); arrow([194,67],[162,67]); arrow([194,143],[162,143]); box(372,44,248,122,'',{fill:'p',dash:true}); text(496,34,'waiting: network, timer, channel',{size:14}); for (let i=0;i<24;i++) box(386+(i%8)*28,58+Math.floor(i/8)*34,24,26,'G',{mono:true,size:13,fill:'w',r:3,c:'dim'}); arrow([370,186],[250,186],{c:'soft'}); text(312,206,'ready again',{size:14,c:'soft'})
```

## Waiting costs no thread | parked | a waiting G gives its place away

When a goroutine waits for a channel, a lock, a timer or the network, the runtime puts it aside and the M takes the next G. The one that waits is only a little memory. We let ten thousand wait and count the threads:

```go run vary type
package main

import (
	"fmt"
	"runtime"
	"runtime/pprof"
	"sync"
	"time"
)

func main() {
	var wg sync.WaitGroup
	for range 10_000 {
		wg.Go(func() { time.Sleep(200 * time.Millisecond) })
	}
	time.Sleep(50 * time.Millisecond)
	threads := pprof.Lookup("threadcreate").Count()
	fmt.Println("goroutines:", runtime.NumGoroutine(), "threads:", threads)
	wg.Wait()
}
```

Some calls hold the **thread** itself, for example reading a file on many systems, or C code. Then the M is stuck together with its G. The runtime takes the P away from it and gives it to another M, and if there is none it starts one. So the other goroutines go on, and the number of threads can be higher than the number of Ps.

## How many at the same moment | GOMAXPROCS | cores, or the CPU limit of the container

`GOMAXPROCS` is the number of Ps. By default it is the number of cores that the program may use.

```go run vary
fmt.Println("cores:", runtime.NumCPU(), "Ps:", runtime.GOMAXPROCS(0))
```

In a [container](@containers) there is a second number: the CPU limit. A container on a machine with 64 cores may be allowed the time of only 2. Before Go 1.25, a program there started 64 Ps. With enough to calculate, it used up its time in the first moments of each period (typically 100 ms), and was then stopped by the operating system until the next one began. Users saw answers that were late for no visible reason.

Since Go 1.25, on Linux, the runtime reads the limit and uses the smaller number, rounded up and at least 2 on a machine with several cores. It looks again from time to time, because the limit can change. If you set `GOMAXPROCS` yourself, in the environment or in code, this is switched off. So remove old lines that set it by hand.

## Nobody keeps the desk | preemption | a long run is interrupted

What if a goroutine never waits and only calculates? One P, and an endless loop on it:

```go run vary
runtime.GOMAXPROCS(1)
go func() {
	for {
	}
}()

start := time.Now()
time.Sleep(time.Millisecond)
fmt.Println("I got my turn after", time.Since(start).Round(time.Millisecond))
```

`main` did get its turn, only later than it asked for. When a goroutine has run for about 10 ms, the runtime interrupts it and puts it back in line. So one hungry goroutine slows others down and cannot shut them out.

::: trap runtime.Gosched and other tricks
In old code or in a hurry you may meet `runtime.Gosched()` ("let others go first") or a short `Sleep`, put there so that "the other goroutine is finished by now". The scheduler promises no order and no speed. Such code works on one machine and fails on the next. If you need an order, say so with a [channel](@channels), a [lock](@mutex) or a [WaitGroup](@waiting).
:::

::: predict How many can run?
A program has `GOMAXPROCS=4`. 1000 goroutines wait for the network, 6 are calculating. How many run at this moment, and what do the others do?
---
4 of the 6 run, one on each P. The other 2 are ready and stand in line. They get a turn when one of the 4 waits, ends or has used up its time. The 1000 are parked: they need a little memory and no core, until their data arrives.
:::

::: exercise Too many Ps
A service runs in a container with a CPU limit of 2, on a machine with 32 cores. It was built with Go 1.24. Now and then answers take much longer, though the machine is half asleep. What do you suspect? Name two ways to repair it.
---
The program has 32 Ps and only the time of 2 cores. With enough to calculate, it uses up its share early in each period and is stopped until the next one.

1. Build it with Go 1.25 or later, with that version in the `go` line of `go.mod`. Then it takes 2 by itself.
2. Until then, set the environment variable `GOMAXPROCS=2` for the container.

To be sure, first look at the counter for throttling that the container system keeps. A guess is not a finding.
:::

::: quiz 5000 goroutines wait for answers from the network. How many threads do they need?
- [ ] 5000, one for each
- [ ] As many as there are cores
- [x] None, while they wait
---
A goroutine that waits for the network is parked in memory. A thread is needed again when data arrives and there is something to do.
:::
