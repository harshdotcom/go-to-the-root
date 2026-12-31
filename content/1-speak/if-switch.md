---
title: "If and switch: one question, one way"
key: Decide
lead: A program decides by asking a question that is true or false. If handles one question. Switch chooses among many answers. A few habits keep the path easy to follow.
hook: "An if is the height line at a fairground ride: it asks one question with the answer yes or no, and then you go one way."
roots: change, trust
links: "for-loops: the same yes-or-no question, asked again and again; errors: if err != nil is this pattern; validation: a row of early returns that guard the door; status-codes: a handler chooses one answer and must then stop"
terms: "condition = an expression that is true or false; bool = the type with only the two values true and false; early return = leaving a function as soon as you know that you cannot go on; case = one of the answers in a switch"
docs: "If and switch in Effective Go | https://go.dev/doc/effective_go#if; Switch statements | https://go.dev/ref/spec#Switch_statements"
---
```scene alt="Om, a small child, stands under a height line of 120 at a fairground ride. Mo asks: height at least 120? The answer is false."
ground(204); line(92,60,92,203); path('M92 78H176',{fill:'y'}); path('M92 70H176V88H92Z',{fill:'y'}); text(134,84,'120',{mono:true,size:15}); person(136,202,{who:'om',mood:'sad'}); person(262,202,{who:'mo',look:'l',pose:'stop',mood:'calm',say:'height >= 120 ?',smono:true,sx:236,sy:18}); text(46,136,'false',{mono:true,size:18,c:'r'})
```

::: why
A processor runs one instruction after the other. If that were all, a program would do the same thing every time, whatever you give it. So the machine has one more trick: it can compare two values and, depending on the result, continue at another place. Every decision in software is built from this. It also means that a decision has to be brought down to a question with two answers: yes or no, `true` or `false`.
:::

## A condition is true or false | if | runs the block only when the answer is true

```go run type
height := 112
if height >= 120 {
	fmt.Println("Welcome on board.")
} else {
	fmt.Println("Sorry, not yet.")
}
```

The question is the **condition**. It needs no brackets around it, but the block always needs its braces. These signs compare: `==` equal, `!=` not equal, `<`, `<=`, `>`, `>=`.

You can join questions. `&&` means "and", `||` means "or", `!` means "not":

```go run
age, withParent := 11, true
if age >= 14 || (age >= 10 && withParent) {
	fmt.Println("may enter")
}
fmt.Println(!withParent)
```

Go reads from left to right and stops as soon as the answer is clear. In `n != 0 && 100/n > 5`, the division never happens when `n` is 0.

The condition must be a `bool`. A number is not a question:

```go error="non-boolean condition"
guests := 3
if guests {
	fmt.Println("open the door")
}
```

## Make the value where you ask | if x := ...; x > 0 | the name lives only inside the if

Often you need a value only for the question. Go lets you make it in the same line, before a semicolon:

```go run
name := "Bartholomew"
if n := len(name); n > 8 {
	fmt.Println("too long by", n-8)
} else {
	fmt.Println("fits,", n, "letters")
}
```

`n` can be used in the whole `if`, the `else` included, and is gone after it. That is the [scope](@variables) you know, put to work: a short life means less to remember. You will meet this form often in Go programs.

## Leave early | early return | deal with the bad case and go

When something is wrong, say so and leave. `return` ends the function, here `main`:

```go run hl=4,8
stock, wanted := 3, 5
if wanted <= 0 {
	fmt.Println("order at least one")
	return
}
if wanted > stock {
	fmt.Println("only", stock, "left")
	return
}
fmt.Println("sold", wanted)
```

Each `if` guards the door against one problem. After the last guard you know that all is well, and the main work stands at the left edge, without an `else`.

```scene w=640 h=190 alt="On the left, code with nested ifs moves further to the right with every question. On the right, guards at the left edge leave early and the main work stays straight." cap="Left: each question moves the work further in. Right: each guard leaves, and the work stays at the edge."
paper(20,30,270,140,'if ok {\n    if inStock {\n        sell()\n    } else { ... }\n} else { ... }',{size:15,hl:3}); paper(350,30,270,140,'if !ok { return }\nif !inStock { return }\n\nsell()',{size:15,hl:4}); text(155,20,'boxes in boxes',{size:15}); text(485,20,'guards first',{size:15})
```

## Choose one of many | switch | the first match runs, then it is over

```go run type
day := "Sat"
switch day {
case "Sat", "Sun":
	fmt.Println("open 10 to 16")
case "Mon":
	fmt.Println("closed")
default:
	fmt.Println("open 8 to 20")
}
```

`switch` compares the value with each case, from top to bottom. The first match runs, and **only** that one. In some other languages the program then falls into the next case unless you write `break`. In Go it does not, unless you ask for it with the rare word `fallthrough`. `default` runs when nothing matched.

Without a value, each case is a question of its own. This reads better than a long chain of `else if`:

```go run
marks := 72
switch {
case marks >= 90:
	fmt.Println("excellent")
case marks >= 60:
	fmt.Println("passed")
default:
	fmt.Println("try again")
}
```

::: trap The wide case first
The first match wins, so the order matters. Here the second case can never run:

```go run
marks := 95
switch {
case marks >= 60:
	fmt.Println("passed")
case marks >= 90:
	fmt.Println("excellent")
}
```

Put the narrow question before the wide one.
:::

::: predict Which lines are printed?
```go run
total := 0
if total := 50; total > 20 {
	total = total + 1
}
fmt.Println(total)
switch total {
case 0:
	fmt.Println("empty")
case 51:
	fmt.Println("full")
}
```
---
The `:=` inside the `if` made a new `total` that lived only there. The outer one is still 0, so the switch finds `case 0`, runs it, and stops.
:::

::: exercise Leap year
A year is a leap year if it can be divided by 4, but not by 100, unless it can also be divided by 400. Write it for the year 2100. Remember: `%` gives the rest of a division.
---
```go run
year := 2100
leap := year%4 == 0 && (year%100 != 0 || year%400 == 0)
if leap {
	fmt.Println(year, "is a leap year")
} else {
	fmt.Println(year, "is not a leap year")
}
```

The answer to a question is a value like any other. You can give it a name, and a good name explains the rule.
:::

::: quiz In a Go `switch`, what happens after a matching case has run?
- [ ] The next case runs too, unless you write `break`
- [ ] All other matching cases run as well
- [x] The switch is over
---
One case at most. If two values need the same treatment, write them in one line: `case "Sat", "Sun":`.
:::
