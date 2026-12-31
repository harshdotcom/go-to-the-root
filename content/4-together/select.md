---
title: "Select: whichever comes first"
key: Select
lead: A receive waits for one channel. Select waits for several at once and takes the first that is ready. That is how you add a time limit, a stop signal or a "not now".
hook: "You listen for the door and the phone at the same time, and you answer whichever rings first."
roots: many, distance
links: "channels: select chooses between their sends and receives; context: its Done channel is one of the cases almost everywhere; timeouts: the same idea for calls to other machines; goroutine-leaks: what happens to the one who was not chosen"
terms: "select = a statement that waits for several channel operations and does one of them; default case = the branch that runs when nothing is ready; timeout = giving up after a set time"
docs: "Select statements, Go specification | https://go.dev/ref/spec#Select_statements; time.After | https://pkg.go.dev/time#After"
---
```scene alt="Kabir stands between a front door with a bell and a ringing phone on a table. He listens to both."
ground(204); door(48,204,{w:62,h:128}); ring(92,130,8,8,{fill:'y'}); dot(92,130,2.6); const k=person(160,202,{who:'kabir',pose:'shrug',mood:'oh'}); table(212,204,92,{h:58}); path('M232 146Q232 122 258 122Q284 122 284 146Z',{fill:'r'}); ring(258,134,7,7,{fill:'w'}); path('M226 122Q222 108 236 108H280Q294 108 290 122L276 122V116H240V122Z',{fill:'r'}); for (const [x,y,a] of [[300,96,1],[216,96,-1]]) path(`M${x} ${y}l${8*a} -8M${x+a*2} ${y+10}l${10*a} -3`,{c:'r'}); text(160,62,'?',{size:30}); path('M104 116l8 -8M108 126l10 -2',{c:'dim'})
```

::: why
A goroutine that waits for one thing is deaf to everything else. But in a real program, there are always at least two things to wait for: the answer, and the moment when it is no longer worth waiting. Asking one channel after the other does not help, because you would hang at the first while the second has news. You need one wait that several things can end.
:::

## The first that is ready | first ready wins | waits for all, does exactly one

```go run type
door, phone := make(chan string), make(chan string)
go func() {
	time.Sleep(80 * time.Millisecond)
	door <- "a parcel"
}()
go func() {
	time.Sleep(20 * time.Millisecond)
	phone <- "Zoya calls"
}()

for range 2 {
	select {
	case p := <-door:
		fmt.Println("door:", p)
	case c := <-phone:
		fmt.Println("phone:", c)
	}
}
```

It looks like a `switch`, but each `case` is a send or a receive. `select` waits until one of them can go on, does that one, runs its lines, and is finished. The others are left untouched. To hear more than one, put it into a loop.

If several are ready at the same moment, it picks one at random. So no channel is always last, and you must not count on the order of the cases:

```go run vary
a, b := make(chan int, 1000), make(chan int, 1000)
for range 1000 {
	a <- 1
	b <- 1
}
fromA := 0
for range 1000 {
	select {
	case <-a:
		fromA++
	case <-b:
	}
}
fmt.Println("from a:", fromA, "from b:", 1000-fromA)
```

## If nothing is ready | default | do not wait at all

With a `default`, `select` never waits. That turns a send or receive into a question: "can it be done right now?"

```go run hl=6-7
shelf := make(chan string, 2)
for _, order := range []string{"soup", "rice", "tea"} {
	select {
	case shelf <- order:
		fmt.Println("took", order)
	default:
		fmt.Println("sorry, too busy for", order)
	}
}
```

Saying no at once is often better than letting everybody wait. A server under heavy load does the same with a [rate limit](@rate-limits).

## Not for ever | time.After | a channel that speaks when time is up

`time.After(d)` gives you a channel on which one value arrives after `d`. As a second case, it is a time limit:

```go run
answer := make(chan string, 1)
go func() {
	time.Sleep(200 * time.Millisecond) // a slow server
	answer <- "42"
}()

select {
case a := <-answer:
	fmt.Println("answer:", a)
case <-time.After(50 * time.Millisecond):
	fmt.Println("no answer in time")
}
```

Nobody told the slow goroutine that we have left. It goes on until it can put down its answer. The shelf with **one place** lets it do that and end. Without it, it would wait for ever, and that is a [leak](@goroutine-leaks). To really call off the work you need [context](@context).

## Switch a case off | nil channel | a nil channel is never ready

A nil channel waits for ever, and inside a `select` that is useful: the case is out of the game. Here two sources are read until both are closed.

```go run hl=16,22
func source(items ...string) <-chan string {
	ch := make(chan string, len(items))
	for _, x := range items {
		ch <- x
	}
	close(ch)
	return ch
}

a, b := source("a1", "a2"), source("b1")
count := 0
for a != nil || b != nil {
	select {
	case _, ok := <-a:
		if !ok {
			a = nil // closed: never choose this case again
			continue
		}
		count++
	case _, ok := <-b:
		if !ok {
			b = nil
			continue
		}
		count++
	}
}
fmt.Println("received", count)
```

Without `a = nil`, the closed channel would be ready all the time and give zero values, and the loop would never end.

::: trap A loop that never rests
```go run vary unsafe
done := make(chan bool)
go func() {
	time.Sleep(20 * time.Millisecond)
	close(done)
}()

rounds := 0
for waiting := true; waiting; {
	select {
	case <-done:
		waiting = false
	default:
		rounds++ // nothing to do, look again
	}
}
fmt.Println("looked", rounds, "times")
```

The `default` turned a quiet wait into a race around the block. It keeps a whole core busy and achieves nothing. If you have nothing else to do, leave the `default` out and let `select` wait.
:::

::: predict How long does this wait?
```go run
var ch chan int
select {
case <-ch:
	fmt.Println("got one")
case <-time.After(time.Second):
	fmt.Println("time is up")
}
```
---
One second. `ch` is nil, because nobody made it, so its case can never be chosen. Only the clock is left. Without the second case, the program would stop with a deadlock.
:::

::: exercise The faster of two
Write `fastest(a, b func() string) string`. It starts both and returns the first answer. The slower one must be able to finish and end.
---
```go run
func fastest(a, b func() string) string {
	answers := make(chan string, 2)
	go func() { answers <- a() }()
	go func() { answers <- b() }()
	return <-answers
}

near := func() string { time.Sleep(10 * time.Millisecond); return "near" }
far := func() string { time.Sleep(60 * time.Millisecond); return "far" }
fmt.Println(fastest(far, near))
```

One channel for both, so not even a `select` is needed. The two places on the shelf are for the slower one: its value stays there, and the memory is collected later.
:::

::: quiz Two cases of a `select` are ready at the same moment. Which one runs?
- [ ] The one that stands first in the code
- [ ] Both, one after the other
- [x] One of them, chosen at random
---
`select` does exactly one. The random choice keeps a busy channel from pushing out a quiet one. If one signal is more important, check it on its own first.
:::
