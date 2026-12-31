---
title: "Structs: values that belong together"
key: Struct
lead: A struct puts several values into one, and gives each a name. It is how you teach Go about the things in your world, such as a booking, a user or a price.
hook: "A struct is a filled-in form: the facts about one thing are on one sheet, each beside its name, and they travel together."
roots: bytes, change
links: "methods: actions that belong to a struct; json: a struct becomes a message between machines; tables-keys: a row in a database table is a struct on disk; layers: which struct belongs to which layer"
terms: "struct = a type made of named fields; field = one named part of a struct; struct literal = a struct value written out, like Booking{Name: \"Asha\"}; padding = unused bytes between fields that keep the next one at a good address"
docs: "Struct types | https://go.dev/ref/spec#Struct_types; Package unsafe, Sizeof and Alignof | https://pkg.go.dev/unsafe"
---
```scene alt="Meera holds up a form with the title Booking and three lines: Name Asha, Seats 2, Paid true."
ground(204); path('M112 42H288V178H112Z',{fill:'w'}); path('M112 42H288V70H112Z',{fill:'y'}); text(200,62,'Booking',{mono:true,size:16}); for (const [y,a,b] of [[94,'Name','"Asha"'],[126,'Seats','2'],[158,'Paid','true']]) { text(124,y,a,{mono:true,size:15,anchor:'start',c:'soft'}); text(196,y,b,{mono:true,size:15,anchor:'start'}); line(190,y+8,276,y+8,{c:'dim',sw:1.4}); } person(62,202,{who:'meera',look:'r',mood:'happy',hr:[108,128]})
```

::: why
A booking has a name, a number of seats, and a yes or no for "paid". In memory these are only bytes, and nothing says that they belong together. If you keep them in three variables, you have to pass three variables around, and with two bookings you have six. Sooner or later the name of one ends up with the seats of the other. A struct ties them into **one value** with one name, so they cannot be separated by accident.
:::

## Describe the form once | type struct | a new type with named fields

```go run type
type Booking struct {
	Name  string
	Seats int
	Paid  bool
}

b := Booking{Name: "Asha", Seats: 2}
fmt.Println(b.Name, b.Seats, b.Paid)
b.Seats = 3
fmt.Printf("%+v\n", b)
```

`type Booking struct` describes the form: which **fields** it has and what kind of value goes into each. `Booking{...}` fills one in. The dot reaches a field, for reading and for writing. A field that you leave out gets its [zero value](@zero-values), so `Paid` is `false`.

`%+v` prints a struct with the names of its fields. You will use that a lot while you look for mistakes.

(Fields that begin with a capital letter can be used by other packages. More about that in [packages](@packages).)

## One value, copied as one | copied whole | b := a gives a second, separate form

::: watch Two forms
```go run
type Booking struct {
	Name  string
	Seats int
}

a := Booking{Name: "Asha", Seats: 2}
b := a
b.Name = "Ravi"
p := &a
p.Seats = 5
fmt.Println(a, b)
```
@ 7 | a, b | `b := a` copied every field.
@ 8 | a, b | A change in `b` stays in `b`.
@ 10 | a, b | `p` leads to `a`, so this writes on the form of `a`.
:::

With a [pointer](@pointers) to a struct you may write `p.Seats`. Go follows the pointer for you, so you do not need `(*p).Seats`.

A field can be a struct as well. Then the inner form lies inside the outer one:

```go run
type Address struct {
	City string
	Zip  string
}

type Guest struct {
	Name string
	Home Address
}

g := Guest{Name: "Zoya", Home: Address{City: "Pune", Zip: "411001"}}
fmt.Println(g.Home.City)
```

## Compare them like numbers | == | equal when every field is equal

```go run type
type Seat struct {
	Row, Number int
}

mine := Seat{Row: 4, Number: 12}
fmt.Println(mine == Seat{Row: 4, Number: 12})
fmt.Println(mine == Seat{Row: 12, Number: 4})
```

This works when every field can be compared. Numbers, strings, `bool`, pointers and other such structs can. Slices, maps and functions cannot, and then the compiler refuses `==` for the whole struct.

## Side by side in memory | side by side | one after another, sometimes with gaps

The fields lie next to each other, in the order in which you wrote them. A struct adds no name tags and no hidden header. The names exist for the compiler, and the machine code only knows "8 bytes further".

```go run
type Seat struct {
	Row, Number int64
}

fmt.Println(unsafe.Sizeof(Seat{}))
```

::: deep Why the order of the fields can matter
A processor likes to find an 8-byte number at an address that can be divided by 8. So the compiler leaves gaps, called **padding**, where they are needed. Here are the same three fields in two orders:

```go run
type Loose struct {
	Open  bool
	Price int64
	Vip   bool
}

type Tight struct {
	Price int64
	Open  bool
	Vip   bool
}

fmt.Println(unsafe.Sizeof(Loose{}), unsafe.Sizeof(Tight{}))
```

```scene w=640 h=170 alt="Loose needs three rows of eight bytes, with seven unused bytes after each bool. Tight needs two rows, with six unused bytes at the end." cap="Each row is 8 bytes. Grey bytes are padding. Op stands for Open."
const row=(x,y,names)=>{ for (let i=0;i<8;i++) box(x+i*31,y,31,30,names[i]??'',{fill:names[i]?'y':'s',r:0,mono:true,size:12}); }; const wide=(x,y)=>box(x,y,248,30,'Price',{fill:'b',r:0,mono:true,size:15}); text(154,26,'Loose: 24 bytes',{size:16}); text(474,26,'Tight: 16 bytes',{size:16}); row(30,42,['Op']); wide(30,78); row(30,114,['Vip']); wide(350,42); row(350,78,['Op','Vip'])
```

These numbers are for a 64-bit machine. For one booking it means nothing. For ten million in memory, it is 80 MB. First choose the order that reads well, and change it only when you have measured that it matters.
:::

::: trap Values without names
You may leave out the field names if you give all values in order. Then the compiler can only check the types:

```go run
type Seat struct {
	Row, Number int
}

fmt.Printf("%+v\n", Seat{12, 4})
```

The person wanted row 4, number 12. Both are `int`, so nothing complained. Write the names. They also keep your code working when somebody adds a field.
:::

::: predict Whose seats change?
```go run
type Booking struct{ Seats int }

func addSeat(b Booking) {
	b.Seats++
}

b := Booking{Seats: 2}
addSeat(b)
fmt.Println(b.Seats)
```
---
Still 2. A struct is a value, and the function got a copy of the whole form. It wrote on the copy, and the copy was thrown away.
:::

::: exercise A price with a currency
Make a struct `Money` with an amount in the smallest unit and a currency like "INR". Write `add(a, b Money) (Money, error)`, which refuses to add two different currencies.
---
```go run
type Money struct {
	Amount   int64
	Currency string
}

func add(a, b Money) (Money, error) {
	if a.Currency != b.Currency {
		return Money{}, errors.New("different currencies")
	}
	return Money{Amount: a.Amount + b.Amount, Currency: a.Currency}, nil
}

fmt.Println(add(Money{4000, "INR"}, Money{500, "INR"}))
fmt.Println(add(Money{4000, "INR"}, Money{500, "EUR"}))
```

`Money{}` is a form with nothing filled in. It is the usual thing to return next to an error. The amount and its currency now travel together, so `add` always has what it needs for the check.
:::

::: quiz What does `b := a` do when `a` is a struct?
- [ ] Both names now mean the same struct
- [x] It copies all fields into a new struct
- [ ] It copies only the first field
---
A struct is a value like a number. If you want two names for one struct, use a pointer: `p := &a`.
:::
