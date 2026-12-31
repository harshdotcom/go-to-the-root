---
title: "The garbage collector: what can still be reached?"
key: Collector
lead: You never give memory back in Go. A part of your program finds out what can no longer be reached and frees it. Knowing how it looks for that explains what it costs, and why memory can still run full.
hook: "The collector starts at the things you hold in your hand and follows every string: what no string leads to can go."
roots: bytes, truth
links: "stack-heap: only values on the heap need collecting; goroutine-leaks: a goroutine that never ends holds on to its memory; caching: a cache without a limit is a leak with a good name; containers: the memory limit that GOMEMLIMIT has to respect"
terms: "garbage = values on the heap that the program can no longer reach; garbage collector = the part of the running program that finds and frees garbage; root = a place where the search begins, such as a local or global variable; reachable = found by following pointers from a root; memory leak = memory that is never freed although nobody needs it"
docs: "A guide to the Go garbage collector | https://go.dev/doc/gc-guide; The Green Tea garbage collector | https://go.dev/blog/greenteagc; Go 1.26 release notes | https://go.dev/doc/go1.26"
---
```scene alt="Tara holds a string that leads to box a, and from there to box b. Two other boxes have no string. Mo sweeps them towards a bin."
ground(204); const t=person(36,202,{who:'tara',look:'r',pose:'give',mood:'calm'}); box(94,70,38,34,'a',{fill:'g',mono:true,size:16}); box(152,40,38,34,'b',{fill:'g',mono:true,size:16}); string([t.hr[0]+3,t.hr[1]-2],[94,92],{sag:16}); string([132,84],[152,62],{sag:10}); box(112,164,34,34,'c',{fill:'r',mono:true,size:16}); box(154,164,34,34,'d',{fill:'r',mono:true,size:16}); const m=person(222,202,{who:'mo',look:'l',mood:'happy',pose:'pull'}); line(m.hr[0]+6,m.hr[1]-22,196,196,{sw:3}); bin(290,203); text(246,46,'still in use',{size:15,c:'g'}); text(120,150,'no string',{size:14.5,c:'r'})
```

::: why
Memory is limited, so what is no longer needed must be freed. If people do it by hand, they make two mistakes. They forget, and the program grows until it stops. Or they free something too early, and another part still uses it. The second one is the worse: strange values appear far away from the mistake. But there is a fact that a machine can check. A value can only be used if some variable leads to it. If none does, no line of your program will ever see it again, and it is safe to take it away.
:::

## Reachable or garbage | reachable | can a variable still lead to it?

```go run type hl=12,16
func used() uint64 {
	runtime.GC()
	var m runtime.MemStats
	runtime.ReadMemStats(&m)
	return m.HeapAlloc / 1_000_000
}

a := make([]byte, 50_000_000)
b := a
fmt.Println("a and b:", used(), "MB")

a = nil
fmt.Println("only b: ", used(), "MB")
fmt.Println("b works:", b[0], len(a))

b = nil
fmt.Println("nobody: ", used(), "MB", len(b))
```

`runtime.GC()` asks the collector to work now. You need that only for experiments like this one. After `a = nil`, the 50 MB are still there, because `b` leads to them. Only when the last way is cut do they become **garbage**.

You do not have to write `= nil` in normal code. When a function returns, its variables are gone, and the ways that began there are gone as well. The compiler even knows the last line that uses a variable, and after it the variable no longer counts.

## Follow, then free | mark and sweep | mark what you reach, free all the rest

The collector works in two steps:

1. **Mark.** It begins at the **roots**: the variables of the running functions and the global ones. It follows every pointer to the next value, and from there to the next, and marks everything it finds.
2. **Sweep.** Whatever has no mark is free and can be used again.

```scene w=640 h=200 alt="A root leads to value a, a leads to b and c. These are marked green. Values d and e point to each other, but no root leads to them, so they are free." cap="d and e point at each other, but no root leads to them. So both can go."
box(24,74,92,46,'root',{fill:'y',size:17}); const v=(x,y,t,f)=>box(x,y,54,44,t,{fill:f,mono:true,size:17}); v(188,75,'a','g'); v(312,30,'b','g'); v(312,122,'c','g'); v(456,75,'d','r'); v(570,75,'e','r'); arrow([116,97],[184,97]); arrow([242,88],[308,56]); arrow([242,106],[308,140]); arrow([510,86],[566,86]); arrow([570,110],[514,110]); text(214,190,'marked: stays',{size:15.5,c:'g'}); text(540,190,'not marked: free',{size:15.5,c:'r'})
```

Most of this happens **while** your program goes on working. It has to stand still only for very short moments. The marked values are not moved to another place.

::: deep Green Tea, the collector since Go 1.26
Following pointers one by one jumps around in memory, and you know from [arrays](@arrays) that jumping is slow. Since Go 1.26 the default collector, with the name **Green Tea**, looks at whole pages of small values and not at single ones. So it works more often with neighbours. The release notes expect 10 to 40 percent less work for the collector, in programs that use it heavily. The idea of mark and sweep has stayed.
:::

## What it costs you | allocations | the more you request, the more often it runs

The collector runs again when enough new heap memory has been requested. So its work depends on two things: how much is alive and has to be followed, and how quickly you ask for more. You can change the second one. Here the same work is done with new memory each time, and then with one buffer that is used again:

```go run vary hl=10,18
func runs() uint32 {
	var m runtime.MemStats
	runtime.ReadMemStats(&m)
	return m.NumGC
}

func fresh(n int) byte {
	var last byte
	for i := range 10_000 {
		page := make([]byte, n)
		page[i] = 1
		last = page[i]
	}
	return last
}

func reused(n int) byte {
	page := make([]byte, n)
	for i := range 10_000 {
		clear(page)
		page[i] = 1
	}
	return page[0]
}

a := runs()
fresh(100_000)
b := runs()
reused(100_000)
c := runs()
fmt.Println("new each time:", b-a, "runs of the collector")
fmt.Println("one buffer:   ", c-b, "runs of the collector")
```

`clear` sets all elements to zero. Memory that you do not request does not have to be collected.

## Two settings | GOGC, GOMEMLIMIT | how much may grow, and where to be careful

`GOGC` says how much the heap may grow before the next run. The default is 100: about as much new memory as is alive now. A program with 200 MB in use then grows to about 400 MB between two runs. Double the number, and the collector does roughly half the work, but the program needs more memory. `GOMEMLIMIT` sets a total that the program should not pass, and near that total the collector works harder.

This program keeps about 10 MB alive and requests 2 GB in small pieces. It prints how often the collector ran:

```go run quiet vary file=main.go
package main

import (
	"fmt"
	"runtime"
)

func main() {
	var live [100][]byte
	for i := range 20_000 {
		live[i%100] = make([]byte, 100_000)
	}
	var m runtime.MemStats
	runtime.ReadMemStats(&m)
	fmt.Println("collector runs:", m.NumGC)
}
```

```sh run vary with=main.go
$ go build -o demo .
$ GOGC=100 ./demo
$ GOGC=400 ./demo
$ GOGC=off GOMEMLIMIT=200MiB ./demo
```

You need neither of them to begin with. In a [container](@containers) with a fixed amount of memory, `GOMEMLIMIT` a little below that amount is a good idea. It is a soft limit: the program may still go over it if it really needs the memory.

::: trap Reachable, but forgotten
The collector frees what you **cannot** reach. It does not know what you no longer **need**. This is the usual memory leak in Go:

```go run
seen := map[int][]byte{}
handle := func(request int) {
	seen[request] = make([]byte, 1000)
}

for request := range 50_000 {
	handle(request)
}
fmt.Println("entries kept for ever:", len(seen))
```

Every request leaves something in a map, and nobody ever deletes it. A server runs for months. Every collection that only grows needs a rule for forgetting.
:::

::: predict Two values point at each other
```go run
type Person struct {
	Name   string
	Friend *Person
}

a := &Person{Name: "Asha"}
b := &Person{Name: "Ravi", Friend: a}
a.Friend = b
fmt.Println(a.Friend.Friend.Name)
a, b = nil, nil
fmt.Println(a == nil, b == nil)
```

After the last assignment, can the two be freed, although each still points at the other?
---
Yes. The search begins at the roots, and no root leads to either of them. It does not matter that they point at each other. (A system that only counts pointers would keep them for ever.)
:::

::: exercise A cache that forgets
Change the leaking example so that at most 1000 entries are kept. When it is full, delete the entry that is 1000 requests older.
---
```go run
seen := map[int][]byte{}
handle := func(request int) {
	seen[request] = make([]byte, 1000)
	delete(seen, request-1000)
}

for request := range 50_000 {
	handle(request)
}
fmt.Println("entries kept:", len(seen))
```

`delete` cuts the way to the old entry, and the collector does the rest. For the first thousand requests there is nothing to delete yet, and that is fine.
:::

::: quiz When may the collector free a value?
- [ ] When the function that made it has returned
- [ ] When it has not been used for a while
- [x] When no variable leads to it any more, directly or through others
---
"Not needed" is a judgement that only you can make. "Not reachable" is a fact that the machine can check.
:::
