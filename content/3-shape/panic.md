---
title: "Panic: the emergency brake"
key: Panic
lead: A panic stops the normal course of a goroutine and, if nobody catches it, the whole program. It is for mistakes in the code, not for bad news from the world.
hook: "The red handle is there for real danger. If you missed your stop, you do not pull it."
roots: failure
links: "errors: the normal way to report a failure; defer: deferred functions still run during a panic; goroutines: one of them can bring down all; middleware: a web server catches the panic of one request; graceful-shutdown: how a program should end"
terms: "panic = stopping the normal course because the program itself is wrong; recover = a built-in function that stops a panic, only inside a deferred function; unwinding = leaving one function after another while running their deferred calls; stack trace = the list of functions that were active when it happened"
docs: "Defer, panic and recover | https://go.dev/blog/defer-panic-and-recover; Handling panics, Go specification | https://go.dev/ref/spec#Handling_panics; Code review comments: Don't panic | https://go.dev/wiki/CodeReviewComments#dont-panic"
---
```scene alt="Inside a train, Ravi reaches for the red emergency handle because he missed his stop. Tara, next to him, holds up her hand to stop him."
path('M8 24H312V204H8Z',{fill:'w'}); ground(204,8,312); box(24,50,72,56,'',{fill:'b'}); path('M24 92L46 78L62 90L78 80L96 94',{}); line(8,38,312,38,{c:'dim'}); person(130,202,{who:'ravi',look:'r',mood:'worried',hr:[166,104]}); box(150,52,40,18,'STOP',{fill:'w',size:12.5}); path('M168 72H186V84H168Z',{fill:'r'}); path('M177 84V92M164 92H190V100H164Z',{fill:'r'}); person(262,202,{who:'tara',look:'l',pose:'stop',mood:'oh',say:'Not for that!',sx:264,sy:44})
```

::: why
Some failures belong to life: a file is missing, a user mistypes. The code expects them and has a plan. Others cannot happen if the code is right: index 7 in a list of 3. When such a thing happens, what the program believes about itself is wrong. Every further step could make it worse, for example save nonsense. There is nothing sensible to return, so the best answer is to stop at once and say where.
:::

## What a panic does | unwinding | stop, run the defers, climb, end

You have seen panics that Go itself starts: an index out of range, a write to a nil map. `panic(value)` starts one by hand. From then on, no further line of the function runs. Its [deferred](@defer) calls do, then those of its caller, and so on upwards. At the top the program ends with exit status 2.

```go panic="page 0 does not exist"
func open(page int) {
	defer fmt.Println("open: close the book")
	if page < 1 {
		panic(fmt.Sprintf("page %d does not exist", page))
	}
	fmt.Println("reading page", page)
}

defer fmt.Println("main: switch off the light")
open(0)
fmt.Println("never printed")
```

Read the report from the top: first the reason, then the functions that were active, the innermost first. The first line that names a file of **yours** is nearly always the place to look.

## Error or panic? | whose fault? | the world: error. the code: panic

Ask who has to act.

- **The world** brought bad news: no file, no network, wrong input. The caller has to act, so return an [error](@errors).
- **A programmer** broke a promise: a nil where none is allowed, a case that "cannot happen". The code has to be changed, so a panic is right.

A second good use: when the program starts and something is missing without which it cannot work. By habit, functions that panic instead of returning an error have a name with `Must`:

```go panic="missing closing"
word := regexp.MustCompile(`[a-z]+`)
fmt.Println(word.FindString("42 apples"))
regexp.MustCompile(`[a-z`)
```

The pattern is part of the source code. If it is wrong, no user can help, and you want to hear about it at the first start.

## Catch it at a border | recover | in a deferred function, at a border

`recover()` stops a panic and returns its value. It works only when it is called directly by a deferred function. If there is no panic, it returns nil.

```go run type
func safely(name string, job func()) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s: panic: %v", name, r)
		}
	}()
	job()
	return nil
}

var numbers []int
fmt.Println(safely("first", func() { fmt.Println(numbers[3]) }))
fmt.Println(safely("second", func() { fmt.Println("all fine") }))
```

The result has a name here: `(err error)`. A named result is a variable that starts at its zero value, and the caller gets whatever is in it at the very end. So the deferred function can still set it, after the panic.

Do this at a **border**, where one piece of work ends and the next one has nothing to do with it. Go's own web server does so for each request: one request fails, the others go on. Do not put a `recover` into every function. After a panic in the middle of a change, the data of that work can be half done, so throw it away.

## Each goroutine alone | not across | recover sees only its own goroutine

In the next branch you will start functions that run next to each other, with the word `go`. A panic climbs only the calls of its **own** goroutine. The function that started it is not among them, so its `recover` never sees the panic. And a panic that nobody catches ends the whole program, with all other goroutines.

```go panic="broken in the side job" vary
defer func() {
	fmt.Println("main recovered:", recover())
}()
go func() {
	panic("broken in the side job")
}()
time.Sleep(time.Second)
```

"main recovered" was not printed. If a side job must not take the program down, the `recover` has to be inside that job.

::: trap Recover in the wrong place
```go panic="lost" novet
func cleanUp() {
	fmt.Println("recovered:", recover())
}

defer func() {
	cleanUp()
}()
panic("lost")
```

`recover` gave nil. It must be called by the deferred function **itself**. Here the deferred function called another one, and that one called `recover`. `defer cleanUp()` would have worked.
:::

::: predict What is printed, and in which order?
```go run
func work() {
	defer fmt.Println("A")
	defer func() {
		if r := recover(); r != nil {
			fmt.Println("caught", r)
		}
	}()
	panic("B")
}

work()
fmt.Println("C")
```
---
Deferred calls run last in, first out. So the panic is caught first, and from there on all is normal: `A` runs, `work` returns to its caller, and `C` is printed. After a `recover`, the program goes on after the **call** of `work`, not after the line with `panic`.
:::

::: exercise Which one is it?
Error or panic? 1. A user asks for page 900 of a book with 300 pages. 2. The settings file has a fault when the server starts. 3. A `switch` over the four seasons reaches its `default`. 4. The database does not answer.
---
1. Error. Users ask for all kinds of things.
2. Either. `main` can print the error and end with `os.Exit(1)`, and that reads better than a stack trace.
3. Panic. There is no fifth season, so the code is wrong: `panic(fmt.Sprintf("unknown season %v", s))`.
4. Error. Networks fail, and the caller may [try again](@retries).
:::

::: quiz A function gets a file name from a user, and the file does not exist. What fits?
- [ ] `panic`, because the function cannot do its work
- [ ] `panic`, and a `recover` in the caller
- [x] Return an error
---
A missing file is ordinary news from the world. The caller may ask again, create the file or give up. A panic would take that choice away.
:::
