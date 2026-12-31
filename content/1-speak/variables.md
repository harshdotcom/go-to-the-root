---
title: "Variables: a name for a place"
key: Variable
lead: A variable gives a name to a small place in memory. The value in that place may change, but its type never does. Go also makes sure that no name is left lying around unused.
hook: "A variable is a labelled drawer: the label stays, the content can change, and only one kind of thing fits in."
roots: bytes, change
links: "constants: names for values that must never change; zero-values: what is in the drawer before you put something in; pointers: the address of the drawer; tables-keys: a database column has one fixed type too, for the same reason"
terms: "variable = a named place in memory that holds a value; type = what kind of value something is, and what you can do with it; scope = the part of the program where a name can be used; shadowing = a new variable hides an outer one with the same name; assignment = putting a new value into an existing variable"
docs: "Variable declarations | https://go.dev/ref/spec#Variable_declarations; Unused variables and imports | https://go.dev/doc/faq#unused_variables_and_imports"
---
```scene alt="A cabinet with three drawers labelled price, name and open. Meera wants to put the word lots into the price drawer. Mo stops them: only whole numbers."
ground(204); const m=person(38,202,{who:'meera',look:'r',pose:'give',mood:'oh'}); held(m,'"lots"',{fill:'r',size:13,dx:0,dy:14}); cabinet(112,96,[['price  40','y'],'name  "Tea"','open  true'],{w:112,rh:32}); person(278,202,{who:'mo',look:'l',pose:'stop',mood:'calm',say:'Whole numbers only',sx:220,sy:22}); line(120,192,120,203); line(216,192,216,203)
```

::: why
A program works with values: a price, a name, a count. While the program runs, each value sits somewhere in memory, and memory is one long row of numbered bytes. You could write "the 8 bytes at place 824634", but nobody can read that. So you give the place a **name**. And because bytes alone do not say whether they mean a number or a text, the place gets a **type** as well.
:::

::: note Shorter programs from here on
You know the frame now: `package main`, `import`, `func main`. From this lesson on, the page often shows only the lines that matter. The button **Copy program** gives you the whole program with its frame.
:::

## A name for a place | name := value | := makes it, = changes it

```go run type
price := 40
name := "Tea"
fmt.Println(name, price)

price = 45
fmt.Println(name, price)
```

`:=` **makes** a new variable and puts the first value in. `=` puts a new value into a variable that already exists. This is an **assignment**. Read `price = 45` as "price becomes 45". It is an order, not a statement about mathematics. That is why this line makes sense:

```go run
count := 1
count = count + 1
count++
fmt.Println(count)
```

First the right side is worked out with the old value, then the result goes into the place. `count++` is a short form for "one more".

Names are made of letters, digits and `_`, and do not start with a digit. When a name has several words, Go programmers write `pricePerCup`.

## The type stays | one type | the value may change, its type never

Go looks at the first value and picks the type. From then on the place holds only that kind. Four types are enough for the start:

```go run
seats := 120
price := 2.50
city := "Pune"
open := true
fmt.Printf("%T %T %T %T\n", seats, price, city, open)
```

`%T` prints the type of a value: `int` for whole numbers, `float64` for numbers with a decimal point, `string` for text and `bool` for true or false.

```go error="cannot use"
price := 40
price = "lots"
fmt.Println(price)
```

This is found before the program runs. Without a fixed type, the mistake would wait until somebody tries to calculate with "lots".

You can also name the type yourself, with `var`. Do that when there is no first value yet:

```go run
var visitors int
var city string = "Pune"
fmt.Println(visitors, city)
```

A Go variable is never empty or random. Without a first value, a number starts at 0. More about this in [zero values](@zero-values).

## No name left over | declared, not used | a variable you never read is an error

```go error="declared and not used: total"
price := 40
total := price * 3
fmt.Println(price)
```

Many languages say nothing here. Go stops, because an unused variable is often a small bug: somebody calculated `total` and then printed the wrong thing. Here, too. The same rule holds for a package that you import and do not use. (For variables, the rule holds inside functions. For now, that is where all of yours are.)

## Braces are walls | scope | a name lives inside its braces

The part of a program where a name can be used is its **scope**. It starts where the variable is made and ends at the closing brace `}` of the block around it. Code inside can see out. Code outside cannot see in.

```go error="undefined: tip"
price := 40
{
	tip := 5
	fmt.Println(price + tip)
}
fmt.Println(tip)
```

So a name can be short when its block is short. You never have to ask who else in the program uses `tip`.

::: watch A second price, behind the wall
```go run
price := 40
{
	price := 99
	price = price + 1
	fmt.Println("inside", price)
}
fmt.Println("outside", price)
```
@ 1 | price | The outer place holds 40.
@ 3 | price | `:=` makes a **new** place with the same name. The outer one is hidden, not changed.
@ 4 | price | This changes the inner one.
@ 7 | price | The inner one is gone. The outer price was 40 all the time.
:::

::: trap One colon too many
Hiding an outer variable like this is called **shadowing**. It is allowed, and the compiler is silent as long as the inner variable is used. If you wanted to change the outer price, you needed `=`. When a value "does not change", look for a `:=` inside the braces.
:::

::: predict What is printed?
```go run
a := 1
b := a
a = 5
fmt.Println(a, b)
```
---
`b := a` copies the value 1 into a second place. After that, the two have nothing to do with each other. Changing `a` later does not touch `b`.
:::

::: exercise Swap two cups
Two variables hold "tea" and "coffee". Write a program that swaps their values and prints both.
---
```go run
left := "tea"
right := "coffee"

left, right = right, left
fmt.Println(left, right)
```

Go works out the whole right side first, and then fills both places. With one assignment after the other you would need a third variable, or one drink would be lost.
:::

::: quiz What is the difference between `x := 5` and `x = 5`?
- [x] The first makes a new variable, the second changes an existing one
- [ ] The first is for numbers, the second for text
- [ ] There is none, both are allowed everywhere
---
`:=` needs a new name on its left side, `=` needs a name that exists. Mixing them up gives you either a compiler message or, inside braces, a shadow.
:::
