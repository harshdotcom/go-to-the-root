---
title: "Methods: what a value can do"
key: Method
lead: A method is a function that belongs to a type. You call it on a value, with a dot. The one real choice is whether it works on a copy of that value or on the value itself.
hook: "The switch sits on the lamp. You do not have to search the house for it."
roots: change, bytes
links: "value-or-pointer: a receiver is a parameter, so the same choice returns; interfaces: a set of methods is what an interface asks for; http-server: a type becomes a web handler by having one method; closures: another way to keep data and behaviour together"
terms: "method = a function that belongs to a type and is called on a value with a dot; receiver = the value in front of the dot, written before the method name; method set = the methods that a type brings along, which decides which interfaces it fits"
docs: "Method sets, Go specification | https://go.dev/ref/spec#Method_sets; Values or pointers, Go FAQ | https://go.dev/doc/faq#methods_on_values_or_pointers"
---
```scene alt="Asha presses a switch that sits on the pole of a lamp. The lamp shines. The switch has a tag that says On."
ground(204); path('M166 92H226L214 48H178Z',{fill:'y'}); path('M196 92V198M176 203Q196 188 216 203Z'); line(160,102,148,114,{c:'dim'}); line(232,102,244,114,{c:'dim'}); line(172,38,164,26,{c:'dim'}); line(196,36,196,20,{c:'dim'}); line(220,38,228,26,{c:'dim'}); person(140,202,{who:'asha',look:'r',mood:'happy',hr:[184,126]}); box(188,118,16,18,'',{fill:'r',r:3}); tag(256,127,'On()',{size:15})
```

::: why
Data and the actions on it belong together in the head of the reader. If an account is a [struct](@structs) in one place and the ten functions that change it are spread over the program, nobody can say what may happen to an account. Go lets you attach a function to a type. Then the type answers the question "what can I do with you?" itself, and your editor can show the list after you type the dot.
:::

## A function with a value in front | receiver | the value in front of the dot

Between `func` and the name stands the **receiver**: one more parameter, in a special place.

```go run type
type Account struct {
	Owner   string
	Balance int
}

func (a Account) Summary() string {
	return fmt.Sprintf("%s has %d", a.Owner, a.Balance)
}

asha := Account{"Asha", 100}
fmt.Println(asha.Summary())
```

Read it as "a function `Summary` for an `Account`, called `a` in here". Give the receiver a short name, and the same one in every method of the type.

## A copy, or the thing itself | pointer changes it | value: a copy, pointer: the original

Arguments are always copied, and the receiver is an argument. With `(a Account)` the method gets a copy of the account. With `(a *Account)` it gets a [pointer](@pointers) to it, and can change it.

::: watch Two deposits, one arrives
```go run
type Account struct {
	Balance int
}

func (a Account) TryDeposit(n int) {
	a.Balance += n
}

func (a *Account) Deposit(n int) {
	a.Balance += n
}

account := Account{Balance: 100}
account.TryDeposit(50)
account.Deposit(50)
fmt.Println(account.Balance)
```
@ 13 | account.Balance | We start with 100.
@ 6 | a.Balance | Inside `TryDeposit`, the copy says 150.
@ 14 | account.Balance | Back outside, the copy is gone. Nothing was paid in.
@ 10 | a.Balance | `Deposit` follows a pointer, so `a` is the real account.
@ 15 | account.Balance | This time the money stays.
:::

You did not have to write `(&account).Deposit(50)`. For a variable, Go takes the address for you.

::: idea Which one?
Use a pointer receiver when the method changes the value, when the value is large, or when it holds something that must not be copied, such as a [lock](@mutex). Small values that never change, like a date, are fine as values. If one method needs a pointer, give all of them a pointer. In doubt, take the pointer.
:::

## Any type you define | your own types | not only structs, but only yours

A method needs a type that is defined in the same package. It does not have to be a struct.

```go run
type Celsius float64

func (c Celsius) Fahrenheit() float64 {
	return float64(c)*9/5 + 32
}

fmt.Println(Celsius(100).Fahrenheit())
```

You cannot add methods to a type from somewhere else, not even to `int`:

```go error="cannot define new methods on non-local type int"
func (n int) Double() int {
	return n * 2
}
```

This way, a package you import can never change what `int` does in your program.

## The method set | method set | value: some, pointer: all

A pointer can always reach its value, so a `*Account` has every method. A value alone brings only the methods with a value receiver:

| Type | value receivers | pointer receivers |
|---|---|---|
| `Account` | yes | no |
| `*Account` | yes | yes |

`account.Deposit(50)` worked above because `account` is a variable with an address. The table matters where Go cannot take an address, as in the next box, and in the next lesson, where [interfaces](@interfaces) look at exactly this set.

::: trap A map gives you no address
```go error="cannot call pointer method Deposit on Account"
type Account struct{ Balance int }

func (a *Account) Deposit(n int) { a.Balance += n }

accounts := map[string]Account{"asha": {100}}
accounts["asha"].Deposit(50)
```

A map moves its elements when it grows, so it never hands out their address. Store pointers instead: `map[string]*Account`.
:::

::: predict Who is richer after this loop?
```go run
type Account struct{ Balance int }

func (a *Account) Deposit(n int) { a.Balance += n }

accounts := []Account{{100}, {200}}
for _, a := range accounts {
	a.Deposit(10)
}
fmt.Println(accounts)
accounts[0].Deposit(10)
fmt.Println(accounts)
```
---
Nobody, at first. The loop variable `a` is a copy of each element, and `Deposit` faithfully changes that copy. `accounts[0]` is the element itself. A slice element has an address, so the last call works.
:::

::: exercise A basket
Define `Basket` as a slice of prices (`type Basket []int`). Give it a method `Add(price int)` and a method `Total() int`. Which one needs a pointer receiver, and what does the advice above say about the other?
---
```go run
type Basket []int

func (b *Basket) Add(price int) {
	*b = append(*b, price)
}

func (b *Basket) Total() int {
	sum := 0
	for _, p := range *b {
		sum += p
	}
	return sum
}

var b Basket
b.Add(350)
b.Add(120)
fmt.Println(b, b.Total())
```

`Add` changes the length of the slice, and [append](@append) returns a new slice value that has to be stored. That needs the pointer. `Total` could take a value, and takes a pointer only so that both are the same.
:::

::: quiz A method must change a field of its struct. What does it need?
- [ ] A return value with the new struct, always
- [x] A pointer receiver
- [ ] A field name with a capital letter
---
With a value receiver, the method would change its own copy. Returning a new struct is possible too, but then every caller has to store it.
:::
