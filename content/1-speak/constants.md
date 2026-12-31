---
title: "Constants: names for what never changes"
key: Constant
lead: Some values are decided when you write the program and never change while it runs. Give them a name with const. Used well, constants also make lists of choices that the compiler can check.
hook: "A constant is carved in stone: whoever reads it later can be sure that nobody changed it on the way."
roots: change
links: "variables: the places that may change; if-switch: a switch over a typed list of choices; status-codes: HTTP answers such as 404 are constants with names in Go; numbers: what happens when a pure number has to fit in 64 bits"
terms: "constant = a named value that is fixed when the program is compiled; untyped constant = a constant that is only a number or a text and has no type yet; iota = a counter inside a const group, starting at 0; enum = a type with a short list of named values"
docs: "Constants, the Go blog | https://go.dev/blog/constants; Iota | https://go.dev/ref/spec#Iota"
---
```scene alt="A stone with the words SeatsPerRow = 4 carved into it. The child Om rubs it with a cloth, but nothing changes. Kabir says: it stays."
ground(204); path('M112 203V96C116 72 214 72 218 96V203Z',{fill:'s'}); text(165,120,'Seats\nPerRow',{mono:true,size:16}); text(165,168,'= 4',{mono:true,size:22}); const o=person(76,202,{who:'om',look:'r',mood:'oh',hr:[110,132]}); path('M106 122H122V142H106Z',{fill:'b'}); person(268,202,{who:'kabir',look:'l',pose:'hips',mood:'happy',say:'It stays.',sx:262})
```

::: why
Programs are full of fixed numbers: 60 minutes in an hour, 4 seats in a row, status 404. Written as a bare `4` in ten places, the number hides what it means. When the row gets a fifth seat, someone changes nine of the ten. A name solves the first problem, and one single place solves the second. If the compiler also promises that the value never changes, a reader can stop worrying about it.
:::

## Fixed before it runs | const | named once, never assigned again

```go run type
const seatsPerRow = 4
rows := 12
fmt.Println("seats:", rows*seatsPerRow)
```

The value of a constant is known while the compiler works. So it must be something that can be worked out without running the program: numbers, texts, `true` and `false`, and calculations with them.

```go error="cannot assign to seatsPerRow"
const seatsPerRow = 4
seatsPerRow = 5
fmt.Println(seatsPerRow)
```

The message says it in the compiler's words: `seatsPerRow` is not a place that can take a value.

## A pure number has no type yet | untyped | it takes the type that is needed

You learned that a type never changes, and Go does not mix types: an `int` and a `float64` cannot be added. But a constant like `const limit = 100` is only a number, with no type yet. It takes the type of the place where you use it:

```go run
const limit = 100
var people int = limit
var share float64 = limit
fmt.Println(people/3, share/3)
```

The same `limit` was a whole number in one line and a decimal number in the next. (Why the last digit is a 6, you will see in [numbers](@numbers).) This is an **untyped constant**. If nothing asks for a certain type, it gets a default one: `int` for whole numbers, `float64` for numbers with a decimal point, `string` for text.

Because a pure number does not have to fit into a place in memory, it may be huge and it is exact:

```go run
const huge = 1_000_000_000_000_000_000_000
fmt.Println(huge / 1_000_000_000_000_000_000)
```

The `_` is there for your eyes only. `huge` is too large for any whole-number type in Go, but the result, 1000, fits.

## A list of choices | iota | a type, and names that count up

An order is new, or paid, or sent. You could store the text "paid", but then a typing mistake like "payed" is a valid text too. It is better to make a type for the choices, and to name each of them:

```go run type hl=1,4
type Status int

const (
	New Status = iota
	Paid
	Sent
)

var order Status = Paid
fmt.Println(New, Paid, Sent)
fmt.Println(order == Paid, order == Sent)
```

`type Status int` makes a new type. Inside, it is stored as a whole number, but for the compiler it is a different thing. `iota` is a counter that starts at 0 in each `const (` group and goes up by one per line. (Empty lines and comments do not count.) The lines without `=` repeat the rule of the first. `==` asks whether two values are equal.

Such a type with a short list of named values is often called an **enum**. Now the compiler can keep apart what does not belong together:

```go error="cannot use count"
type Status int

const Paid Status = 1

count := 1
var order Status = count
fmt.Println(order == Paid)
```

`count` is a number of things. An order status is not a number of things, even when both are stored in the same way.

::: watch Iota counts the lines
```go run
const (
	Small  = iota
	Medium = iota * 10
	Large  = iota * 10
)
size := Small
size = Medium
size = Large
fmt.Println(size)
```
@ 6 | size | On the first line of the group, `iota` is 0.
@ 7 | size | On the second line it is 1, so 1 times 10.
@ 8 | size | On the third line it is 2.
:::

::: trap The list is not a fence
The compiler refuses a variable of another type, but it accepts any bare number, because a bare number has no type yet:

```go run
type Status int

const (
	New Status = iota
	Paid
)

var order Status = 42
fmt.Println(order == New, order == Paid)
```

There is no status 42, and nobody complained. When a value comes from outside, from a user or a file, check it yourself.
:::

::: note Zero is the first one
A variable without a first value starts at 0, so it is automatically the first name of your list. Put a choice there that is right for "nothing said yet", like `New` or `Unknown`.
:::

::: predict Will it compile?
```go run
const half = 0.5
seats := 10
fmt.Println(half*4, seats*2)
```
---
Yes. `half*4` is a calculation with two pure numbers, so there is nothing to mix. The result is exactly 2, printed as `2`. But `seats * half` would be refused: `seats` is an `int`, and 0.5 cannot become a whole number.
:::

::: exercise Seven days
Make a type `Day` with the names `Monday` to `Sunday`, where Monday is 1. Print the numbers of Monday and Sunday.
---
```go run
type Day int

const (
	Monday Day = iota + 1
	Tuesday
	Wednesday
	Thursday
	Friday
	Saturday
	Sunday
)

fmt.Println(Monday, Sunday)
```

`iota + 1` is the rule of the first line, and all later lines repeat it.
:::

::: quiz Why is `const limit = 100` allowed for an `int` and for a `float64`?
- [ ] Because Go changes types when it has to
- [ ] Because 100 is a small number
- [x] Because an untyped constant takes its type only where it is used
---
Go never changes the type of a variable for you. The constant has no type of its own yet, so nothing has to be changed.
:::
