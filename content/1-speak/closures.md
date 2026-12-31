---
title: "Closures: functions that remember"
key: Closure
lead: A function can be stored in a variable and handed to another function, like a number. And when it is made inside another function, it keeps the variables it uses from there.
hook: "A closure is a function with a backpack: the variables it uses from the place where it was made travel with it."
roots: change, bytes
links: "functions: the plain kind, without a backpack; for-loops: fresh variables in each round; goroutines: work in the background is often a closure; middleware: a function that wraps another function around a web handler"
terms: "function value = a function stored in a variable or handed over like any other value; function literal = a function written in place, without a name; closure = a function together with the outer variables that it uses; captured variable = an outer variable that a closure keeps using"
docs: "Function literals | https://go.dev/ref/spec#Function_literals; Fixing for loops in Go 1.22 | https://go.dev/blog/loopvar-preview"
---
```scene alt="Tara walks away from a house labelled newCounter. On the back is a bag with the label count = 2."
ground(204); path('M20 203V116L58 88L96 116V203Z',{fill:'s'}); door(60,203,{open:true,w:34,h:66}); text(68,76,'newCounter()',{mono:true,size:13.5}); const t=person(218,202,{who:'tara',look:'r',walk:true,mood:'happy',say:'Next is 3',sx:240}); path('M204 126C182 122 178 132 178 146V160C178 170 206 170 208 162Z',{fill:'y'}); line(180,146,206,146); text(150,146,'count',{mono:true,size:14}); text(150,164,'= 2',{mono:true,size:14})
```

::: why
Often two pieces of work are the same except for one step in the middle: sort these names, but by length. Sort those orders, but by date. You do not want to write sorting twice. You want to hand over the step that differs. So a function has to be something you can hand over, a **value**. And the step often needs to know something from the place where you wrote it, such as a limit or a counter. So it has to take those variables along.
:::

## A function is a value | function values | store it, hand it over, call it later

```go run type
double := func(n int) int { return n * 2 }
fmt.Println(double(21))
```

`func(n int) int { ... }` without a name is a function written in place. The variable `double` now holds a function, and its type is `func(int) int`. Without the brackets you mean the function itself. With brackets you call it.

Now other functions can take the step that differs:

```go run hl=2
names := []string{"Kabir", "Om", "Zoya"}
slices.SortFunc(names, func(a, b string) int { return len(a) - len(b) })
fmt.Println(names)
```

`slices.SortFunc` knows how to sort. It asks your function, again and again, which of two values comes first: a negative number means `a`, a positive one means `b`, and 0 means that neither has to.

## It takes its variables along | closure | it keeps the variable, not a copy

```go run type hl=4
func newCounter() func() int {
	count := 0
	return func() int {
		count++
		return count
	}
}

next := newCounter()
fmt.Println(next(), next(), next())

other := newCounter()
fmt.Println(other(), next())
```

`newCounter` has ended long ago, and still `count` lives on, because the function that came back uses it. Such a function is a **closure**: code, plus the outer variables it needs. Every call of `newCounter` makes a new `count`, so `next` and `other` do not disturb each other. Nobody else can reach either of them.

The closure holds the **variable itself**, not the value it had at that time:

::: watch The bag holds the place, not the number
```go run
limit := 10
allowed := func(n int) bool { return n <= limit }
before := allowed(15)
limit = 20
after := allowed(15)
fmt.Println(before, after)
```
@ 1 | limit | An ordinary variable.
@ 3 | limit, before | The function reads `limit` and finds 10.
@ 4 | limit | We change the variable outside.
@ 5 | limit, after | The same call, a new answer: the function reads the variable each time.
:::

## Each round has its own | a fresh variable | a loop variable is new in each round

If a closure keeps the variable, what happens in a loop? Here three functions are made and stored in a list. (`append` adds something to a list, [more about it later](@append).)

```go run
var jobs []func()
for i := range 3 {
	jobs = append(jobs, func() { fmt.Println("job", i) })
}
for _, job := range jobs {
	job()
}
```

Each round of a loop makes a **new** variable `i`, so each function has its own. This is so since Go 1.22. Before that, all rounds shared one `i`, and a program like this printed the same number three times. In old code you may still see the line `i := i`, which made a fresh copy by hand. The version in your `go.mod` decides which rule holds.

::: trap One variable outside the loop
The rule is only for variables made **by the loop**. If you make the variable before it, there is one for all:

```go run
var jobs []func()
n := 0
for n < 3 {
	jobs = append(jobs, func() { fmt.Println("job", n) })
	n++
}
for _, job := range jobs {
	job()
}
```

All three functions look at the same `n`, and by the time they run, it is 3.
:::

::: predict What is printed?
```go run
price := 40
show := func() { fmt.Println("price", price) }
price = 45
show()
```
---
45. The function was made when the price was 40, but it did not look at it then. It reads the variable when it runs.
:::

::: exercise A function that makes functions
Write `adder(step int) func(int) int`. `adder(5)` gives back a function that adds 5 to a number.
---
```go run
func adder(step int) func(int) int {
	return func(n int) int { return n + step }
}

addFive := adder(5)
addTax := adder(18)
fmt.Println(addFive(100), addTax(100))
```

`step` is a parameter, so each call of `adder` has its own.
:::

::: quiz A closure uses an outer variable `limit`. Later the outer code changes `limit`. What does the closure see?
- [ ] The old value, which was copied when the closure was made
- [x] The new value, because it shares the variable
- [ ] Nothing, the program stops
---
Sharing is the point, and also the danger. As long as one thing happens after the other, you can follow it. When things run at the same time, a shared variable needs [protection](@data-races).
:::
