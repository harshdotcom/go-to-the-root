---
title: "Data races: two pens, one number"
key: Data race
lead: When two goroutines touch the same variable at the same time and at least one of them writes, the result is anybody's guess. Go has a tool that finds such places.
hook: "Both read 5. Both write 6. Two people have counted, and one of them has vanished."
roots: many, truth
links: "waiting: separate slots are one way out; mutex: one at a time is another; channels: handing the value over is the third; isolation: the same lost update, between two users of a database; testing: tests run with the race detector"
terms: "data race = two goroutines use the same memory at the same time, and at least one of them writes; lost update = a change that disappears because another write was based on the old value; race detector = the tool behind the flag -race that reports data races while the program runs; happens before = the rule that decides whether one goroutine is sure to see what another has written"
docs: "Data race detector | https://go.dev/doc/articles/race_detector; The Go memory model | https://go.dev/ref/mem"
---
```scene alt="A board shows the number 5. Kabir and Zoya stand on both sides with chalk, and both think: 6."
ground(204); box(116,84,88,74,'',{fill:'s'}); text(160,136,'5',{size:42,mono:true}); line(128,158,118,204); line(192,158,202,204); person(62,202,{who:'kabir',look:'r',mood:'think',hr:[104,120]}); person(258,202,{who:'zoya',look:'l',mood:'think',hr:[216,120]}); thought(20,10,72,44,'6',[62,74],{size:20,mono:true}); thought(228,10,72,44,'6',[258,74],{size:20,mono:true}); path('M104 120L114 114M216 120L206 114',{sw:4})
```

::: why
"Add one to the number" sounds like one action. For the machine it is three: fetch the number from [memory](@seven-roots), add one, put it back. Between the first and the last step, another core can do the same with the same number. Each did its own work without a fault, and still one of the two additions is gone. This does not come from Go. It follows from memory that many share.
:::

## Three steps, not one | read, add, write | in between, another can come

We play it slowly, with one variable for each head.

::: watch How a count gets lost
```go run
board := 5
kabir := board
zoya := board
kabir++
board = kabir
zoya++
board = zoya
fmt.Println(board)
```
@ 2 | board, kabir | Kabir reads the board and keeps the number in his head.
@ 3 | board, kabir, zoya | Zoya reads too, before Kabir has written.
@ 5 | board, kabir, zoya | Kabir writes 6. So far, all is well.
@ 7 | board, kabir, zoya | Zoya adds to the number that **she** saw, and writes 6 over his 6.
:::

`counter++` looks like one step in the code, and can be cut open in exactly this way.

## The numbers disappear | lost updates | fewer than you counted

```go run vary unsafe type
counter := 0
var wg sync.WaitGroup
for range 4 {
	wg.Go(func() {
		for range 100_000 {
			counter++
		}
	})
}
wg.Wait()
fmt.Println("expected 400000, got", counter)
```

No error, no warning, a wrong number, and usually another one each time. This is a **data race**: two goroutines use the same variable at the same time, and at least one of them writes. If all of them only read, there is no trouble.

## Let the tool look | go run -race | reports both places and both goroutines

You will not find these by looking hard. Go can watch every use of memory while the program runs:

```go run race exit=66 vary hl=5,8
counter := 0
var wg sync.WaitGroup

wg.Go(func() {
	counter++
})

counter++
wg.Wait()
```

Run it with `go run -race .`, or `go test -race ./...`. The report names two lines: who touched the memory now, and who touched it before. Those are the two that need an agreement. A watched program is slower and needs more memory, typically 2 to 20 times the time and 5 to 10 times the memory. So it is for tests and trials, not for daily use.

The detector sees only what really happens in this run. Silence means "none seen", not "none there".

## "It worked" proves nothing | three ways out | do not share, lock, or hand over

A race may stay quiet for months and show up on another processor, with more users or a newer compiler. So do not ask whether it goes wrong. Ask for the **rule** that keeps two goroutines apart. There are three good ones:

1. **Do not share.** Each goroutine has its own copy or its own [slot](@waiting), and one adds up at the end.
2. **One at a time.** A [lock](@mutex) guards the variable, and all use it.
3. **Hand it over.** The value goes through a [channel](@channels), and only the one who holds it may touch it.

::: trap A map breaks loudly
Maps have a check built in. Two writers at once, and the runtime ends the program. This is not a normal panic: `recover` cannot stop it.

```go panic="concurrent map" vary
visits := map[string]int{}
var wg sync.WaitGroup
for range 4 {
	wg.Go(func() {
		for range 100_000 {
			visits["home"]++
		}
	})
}
wg.Wait()
```

The check does not catch every case, so a program that survives is not proved right. Reading a map from many goroutines is fine as long as **nobody** writes.
:::

::: deep When is a write sure to be seen?
Even a single write can be missed. Compilers and processors may reorder and keep values close by, as long as **one** goroutine cannot tell the difference. Between goroutines, only certain events give an order. The Go memory model calls it *happens before*:

- `go f()` happens before `f` begins.
- A send on a channel happens before the matching receive is complete.
- An `Unlock` happens before the next `Lock` of the same mutex returns.
- The return of a function started with `wg.Go` happens before the `Wait` that it releases.

If a chain of such events leads from the write to the read, the read sees the write. If there is no chain, and one of the two is a write, it is a race. The model promises that a program without races behaves as if the goroutines took turns, step by step. Its authors add a piece of advice: "Don't be clever."
:::

::: predict Is this a race?
```go run race
total := 0
var wg sync.WaitGroup
wg.Go(func() { total = 42 })
wg.Wait()
fmt.Println(total)
```
---
No. Two goroutines use `total`, but not at the same time: `Wait` returns only after the write is done. The detector stays silent, and the 42 is certain. A race is about the missing order, not about sharing as such.
:::

::: exercise Repair it without a lock
Change the counting example so that no two goroutines ever write to the same variable, and check it with `-race`.
---
```go run race
counts := make([]int, 4)
var wg sync.WaitGroup
for i := range counts {
	wg.Go(func() {
		n := 0
		for range 100_000 {
			n++
		}
		counts[i] = n
	})
}
wg.Wait()

total := 0
for _, n := range counts {
	total += n
}
fmt.Println(total)
```

Each goroutine counts in a local variable and writes its result once. That is right, and also much faster than sharing one number.
:::

::: quiz Your tests ran with `-race` and nothing was reported. What do you know?
- [ ] The program has no data races
- [x] The detector saw no data race in the code that ran this time
- [ ] The program is fast enough for daily use
---
The detector watches a real run. Code that was not reached, or a meeting that did not happen today, stays unseen. Good tests with several goroutines give it more to look at.
:::
