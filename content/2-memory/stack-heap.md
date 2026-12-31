---
title: "Stack and heap: where your values live"
key: Stack, heap
lead: Some values are gone when their function returns, and others have to live on. Go has a place for each kind and chooses for you. When speed matters, you can ask it what it chose.
hook: "The stack is a desk that is cleared when you get up. The heap is a storeroom: things may stay, but someone has to tidy it."
roots: bytes, change
links: "pointers: returning one is safe, and here is why; garbage-collector: the one who tidies the heap; goroutines: each of them has a stack of its own; profiling: find the line that fills the heap"
terms: "stack = memory for the running functions, where each call has its own part; stack frame = the part of the stack that belongs to one call; heap = memory for values that may live longer than the function that made them; escape analysis = the step in which the compiler decides whether a value may stay on the stack"
docs: "Stack or heap? | https://go.dev/doc/faq#stack_or_heap; A guide to the Go garbage collector | https://go.dev/doc/gc-guide"
---
```scene alt="On the left a desk with papers and the sign: cleared when you leave. On the right a storeroom shelf with boxes. Kabir carries one box from the desk to the shelf."
ground(204); table(12,203,84,{h:62}); paper(22,104,28,36,2,{fill:'w'}); paper(56,104,28,36,2,{fill:'w'}); text(54,80,'stack',{size:16}); person(142,202,{who:'kabir',look:'r',walk:true,mood:'happy',pose:'give',say:'Still needed',sx:142}); box(168,110,30,26,'',{fill:'y'}); line(218,203,218,70); line(306,203,306,70); for (const y of [110,152,194]) line(218,y,306,y); for (const [x,y] of [[228,84],[262,84],[240,126],[272,168]]) box(x,y,26,26,'',{fill:'w'}); text(262,58,'heap',{size:16})
```

::: why
Each value needs a place, and one day the place has to be free again, or memory would run full. For most values this day is well known: when the function returns, its variables are not needed any more. But a function may return a pointer, or put it into a list, and then the value must stay. Nobody can say in advance for how long. So there are two kinds of places: one that is cleared all at once, almost for free, and one where somebody has to find out what is still in use.
:::

## A desk for each call | stack frame | made at the call, gone at the return

Every call of a function gets a **frame**: a piece of memory for its parameters and variables. The frames lie on top of each other, like plates, and that pile is the **stack**. When a function returns, its frame is given up. Nothing has to be searched or cleaned.

```scene w=640 h=190 alt="Three pictures of the stack. First main alone. Then main with total on top. Then main alone again." cap="main calls total, and total returns. The place of total is free for the next call."
for (const [x,t,two] of [[40,'before the call',0],[250,'inside total',1],[460,'after the return',0]]) { box(x,100,140,42,'main: price',{mono:true,size:14.5,fill:'w'}); if (two) box(x,54,140,42,'total: sum',{mono:true,size:14.5,fill:'y'}); else if (x>300) box(x,54,140,42,'free',{dash:true,size:15,c:'dim',tc:'soft'}); text(x+70,172,t,{size:15.5}); } arrow([190,98],[240,98]); arrow([400,98],[450,98])
```

This is why making a small local variable costs next to nothing.

## A room for what must stay | the heap | for values that outlive their function

```go run type
type Booking struct {
	Name string
}

func open(name string) *Booking {
	b := Booking{Name: name}
	return &b
}

x := open("Asha")
y := open("Ravi")
fmt.Println(x.Name, y.Name)
```

In C this would be a serious mistake: `b` belongs to the frame of `open`, and that frame is gone. In Go it is safe and normal. The compiler sees that the address of `b` leaves the function, and gives `b` a place that outlives the call from the start, normally on the **heap**. Each call makes a new one.

So the rule for you is short: a Go pointer never leads to a value that is gone. A value lives as long as somebody can reach it.

## The compiler decides | escape analysis | what may outlive the call goes to the heap

You do not choose between stack and heap, and neither `&` nor `new` chooses for you. The compiler asks one question: can I prove that nobody uses this value after the function returns? If yes, it may stay on the stack. If not, it **escapes** to the heap. You can ask for its answers:

```go run file=main.go
package main

import "fmt"

type Booking struct {
	Seats int
}

func leaves() *Booking {
	b := Booking{Seats: 2}
	return &b
}

func stays() int {
	b := new(Booking)
	b.Seats = 2
	return b.Seats
}

func main() {
	fmt.Println(leaves().Seats + stays())
}
```

```sh run with=main.go
$ go build -gcflags="-m -l" . 2>&1 | grep Booking.
$ go build -gcflags="-m -l" . 2>&1 | grep heap
```

`-m` prints the decisions, and `-l` keeps small functions separate, so that the answer is easier to read. `new(Booking)` in `stays` does not escape, although it looks like "make something new". `b` in `leaves` was moved to the heap, although it looks like a normal variable. (Values handed to `fmt.Println` often go to the heap too.)

Without `-l`, the compiler may copy the lines of a small function into its caller. Then even `b` can stay on the stack, in the frame of the caller. So "a pointer is returned" does not always mean "a trip to the heap".

::: note Very large values
A value that is too large for a frame goes to the heap as well, even if nobody else needs it. And a stack is not endless: a function that calls itself for ever ends the program with a "stack overflow".
:::

## What a trip to the heap costs | measure allocations | first correct, then count, then change

A heap value has to be requested, and later the [garbage collector](@garbage-collector) must find out that it is free. Both take time. `testing.AllocsPerRun` counts the requests:

```go run
type Point struct {
	X, Y int
}

//go:noinline
func byPointer(x, y int) *Point { return &Point{x, y} }

//go:noinline
func byValue(x, y int) Point { return Point{x, y} }

sum := 0
fmt.Println("pointer:", testing.AllocsPerRun(1000, func() {
	sum += byPointer(1, 2).X
}))
fmt.Println("value:  ", testing.AllocsPerRun(1000, func() {
	sum += byValue(1, 2).X
}))
```

One request is not worth a thought. A million per second is. So write clear code first. If a program is too slow, measure where the heap values come from, and change those few lines.

::: trap Pointers to save time
"I return a pointer, so that nothing is copied." For a small struct this is often the slower way: the copy of a few bytes is saved, and a trip to the heap is added. Return small structs as values, until a [measurement](@benchmarks) tells you otherwise.
:::

::: predict Is this safe?
```go run
func next() *int {
	n := 0
	n++
	return &n
}

a := next()
b := next()
*a = 50
fmt.Println(*a, *b)
```
---
Yes. Each call has its own `n`, and because its address is returned, the compiler gives each `n` a place that outlives the call. Changing one does not touch the other.
:::

::: exercise One trip less
This function goes to the heap for every call: `func area(w, h int) *int { a := w * h; return &a }`. Change it so that it needs no heap, and prove it with `testing.AllocsPerRun`.
---
```go run
//go:noinline
func area(w, h int) int {
	return w * h
}

sum := 0
fmt.Println(testing.AllocsPerRun(1000, func() {
	sum += area(3, 4)
}))
```

A number is as small as the pointer to it. Nothing is gained by pointing.
:::

::: quiz A function returns `&b`, where `b` is its local variable. What happens?
- [ ] The pointer leads to a place that is already used by others
- [x] The compiler gives `b` a place that outlives the call, normally on the heap
- [ ] The compiler refuses the program
---
The compiler sees that the address leaves the function. That is all it needs to know to give `b` a place that survives the return.
:::
