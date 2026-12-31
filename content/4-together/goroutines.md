---
title: "Goroutines: start it and go on"
key: Goroutine
lead: Put the word go in front of a function call, and the call runs next to you while you go on with the next line. It is so cheap that a web server can start one for every connection.
hook: "You send Om for bread and go on cooking. But if you lock the house and leave, nobody waits for Om."
roots: many
links: "why-concurrency: what it is good for; waiting: how main learns that all are back; stack-heap: each goroutine has a stack of its own; panic: one goroutine can end the program for all; http-server: Go's web server starts goroutines for you"
terms: "goroutine = a function call that runs at the same time as the others in the program; go statement = the word go in front of a call; main goroutine = the one that runs main and whose end is the end of the program"
docs: "Go statements, Go specification | https://go.dev/ref/spec#Go_statements; Why goroutines instead of threads? | https://go.dev/doc/faq#goroutines"
---
```scene alt="Asha cooks at a table in a house. Om runs out of the open door with a shopping bag, thinking of bread."
ground(204); path('M10 204V70L92 22L174 70V204'); person(52,202,{who:'asha',look:'r',mood:'happy',hr:[90,124]}); table(82,204,56,{h:58}); path('M92 128H128V144H92Z',{fill:'y'}); path('M102 118C98 112 106 108 102 100M116 118C112 112 120 108 116 100',{c:'dim'}); path('M174 104H158V204'); const o=person(240,202,{who:'om',look:'r',run:true,mood:'happy',hr:[268,152]}); path('M260 160H284L280 184H264Z',{fill:'b'}); path('M266 160Q272 146 278 160'); thought(196,34,78,42,'bread',[246,112]); for (const y of [140,156,172]) line(196,y,212,y,{c:'dim'})
```

::: why
You want to go on while something else is still under way. The operating system offers threads for this. A thread is not cheap: it reserves a large piece of memory for its stack, and the operating system has to switch between them. With a thread for each of many thousand connections, a machine is soon busy with the threads themselves. So Go puts its own, much lighter thing on top: a function call with a small stack, shared out over a few threads.
:::

## go starts it | go f() | start it, do not wait for it

```go run type
func fetch(what string) {
	time.Sleep(50 * time.Millisecond)
	fmt.Println("back with", what)
}

go fetch("bread")
fmt.Println("I go on cooking")
time.Sleep(100 * time.Millisecond)
```

`go fetch("bread")` returns at once. From here on two **goroutines** are running: the one that runs `main`, and the new one. Often the call is a function written right there: `go func() { ... }()`. Do not forget the `()` at the end, because `go` needs a call.

A goroutine cannot give a result back to the line that started it. If `fetch` returned something, it would be thrown away. How results come home is the subject of the next lessons.

## Nobody waits for it | main ends, all end | the program does not wait

When `main` returns, the program is over. Goroutines that are still running are cut off in the middle. No deferred call runs, no message appears.

```go run vary
func fetch(what string) {
	time.Sleep(50 * time.Millisecond)
	fmt.Println("back with", what)
}

go fetch("bread")
fmt.Println("I lock the house")
```

Om never came back. The `time.Sleep` in the first example hid this, and it is no solution: how long is long enough? Sleep only pretends to wait. [Waiting properly](@waiting) means that the goroutine says when it is done.

## The order is not fixed | any order | each runs when it gets a turn

```go run vary
for i := range 5 {
	go fmt.Print(i, " ")
}
time.Sleep(50 * time.Millisecond)
fmt.Println()
```

Started in the order 0 to 4, finished in another. The next run may be different again. Between two goroutines there is **no order**, unless you make one. A program that is right only in one order is wrong, even if it worked today.

## Small and many | a few kilobytes | the stack starts small and grows

Every goroutine needs a [stack](@stack-heap) for its local variables. It begins with a few kilobytes, and if that is not enough, the runtime gives it a larger one. We start a hundred thousand that do nothing but wait, and look at the memory:

```go run vary
var before, after runtime.MemStats
runtime.ReadMemStats(&before)

stop := make(chan bool) // nobody ever sends, so all of them wait
for range 100_000 {
	go func() { <-stop }()
}
time.Sleep(200 * time.Millisecond)

runtime.ReadMemStats(&after)
fmt.Println("goroutines:", runtime.NumGoroutine())
fmt.Println("stack bytes for each:", (after.StackInuse-before.StackInuse)/100_000)
```

That is why Go programs do not save goroutines. A web server starts one for each connection and lets it wait as long as it has to. (The waiting is done with a [channel](@channels) here, which comes soon.)

::: trap Everything happens at once, also the trouble
Cheap to start does not mean free of cost. A hundred thousand goroutines are fine for your machine. If each of them opens a connection to the same database, it is not fine for the database. Before you write `go` in a loop, ask how often the loop can turn and who is at the other end. A [worker pool](@worker-pools) sets a limit.
:::

::: predict Which number is printed?
```go run
x := 1
go fmt.Println("x is", x)
x = 2
time.Sleep(50 * time.Millisecond)
```
---
1. The arguments are worked out right away, in the goroutine that says `go`. Only the call itself runs later. With `go func() { fmt.Println(x) }()` it would be different: that function reads `x` itself, at an unknown moment, while the other one writes it. This is a [data race](@data-races).
:::

::: exercise A slow greeting
Write `greet(name string, wait time.Duration)`, which sleeps and then prints the name. Start it for three names with different waits, so that they appear in the opposite order in which you started them.
---
```go run
func greet(name string, wait time.Duration) {
	time.Sleep(wait)
	fmt.Println("hello", name)
}

go greet("Asha", 150*time.Millisecond)
go greet("Ravi", 100*time.Millisecond)
go greet("Zoya", 50*time.Millisecond)
time.Sleep(250 * time.Millisecond)
```

The whole takes as long as the last `Sleep`, not as long as the sum of the waits.
:::

::: quiz `main` starts a goroutine and returns straight after. What happens to the goroutine?
- [ ] It finishes its work, then the program ends
- [ ] The compiler reports an error
- [x] It is cut off, wherever it is
---
The end of `main` is the end of the program, and it waits for nobody. If the work matters, `main` must wait for it.
:::
