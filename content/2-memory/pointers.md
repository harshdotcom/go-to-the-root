---
title: "Pointers: where, not what"
key: Pointer
lead: A pointer is a value that says where another value lives. With it, two parts of a program can work on the same thing and not each on a copy.
hook: "A pointer is an address on a card: you do not carry the house, you carry where it stands, and everyone with the card can go there and paint the door."
roots: bytes, distance
links: "functions: they get copies, and a pointer is the way around that; value-or-pointer: which of the two to hand over; stack-heap: why it is safe to return a pointer; tables-keys: a foreign key in a database is an address on a card as well"
terms: "address = the number of the byte in memory where a value starts; pointer = a value that holds an address; dereference = to follow a pointer to the value, written *p; nil pointer = a pointer that leads nowhere"
docs: "Pointer types | https://go.dev/ref/spec#Pointer_types; Go 1.26 release notes, new with an expression | https://go.dev/doc/go1.26; Why is there no pointer arithmetic? | https://go.dev/doc/faq#no_pointer_arithmetic"
---
```scene alt="Ravi holds a small card with the address 7. A string leads from the card to a house with the number 7, which is far bigger than the card."
ground(204); const r=person(56,202,{who:'ravi',look:'r',pose:'give',mood:'happy',say:'It is there'}); held(r,'7',{fill:'y',size:16,w:30,dx:6}); path('M208 203V112L254 72L300 112V203Z',{fill:'w'}); door(254,203,{w:32,h:58,fill:'b'}); text(254,130,'7',{mono:true,size:22}); string([118,132],[206,150],{sag:26}); text(160,196,'address',{size:14,c:'soft'})
```

::: why
Memory is one long row of bytes, and each byte has a number, its **address**. A processor finds everything by address. When a function gets a value, it gets a copy, and whatever it does to the copy, the original does not notice. Sometimes that is wrong: a function should add a guest to **this** list, not to a copy of it. Then you hand over something small that says where the original is. That is a pointer.
:::

## Take the address, follow the address | & and * | &x: where is x? *p: what is there?

```go run type
price := 40
p := &price
fmt.Println(*p)

*p = 45
fmt.Println(price)
```

- `&price` means "the address of price". The variable `p` now holds that address. Its type is `*int`, "pointer to an int".
- `*p` means "the value at that address". You can read it, and you can write to it.

Nobody wrote `price = 45`, and still `price` changed. There is only one place, and it has two ways to reach it.

```scene w=640 h=170 alt="Two variables in memory. The variable p at one address holds the number of the address where price lives. An arrow leads from p to price." cap="Both are ordinary variables. One of them holds an address. (The addresses here are examples.)"
cells(60,66,['...',['45','y'],'...','...',['0x1008','b'],'...'],{cw:88,h:46,size:16}); text(192,56,'price',{mono:true,size:16}); text(456,56,'p',{mono:true,size:16}); text(192,134,'0x1008',{mono:true,size:13.5,c:'soft'}); text(456,134,'0x1020',{mono:true,size:13.5,c:'soft'}); arrow([444,40],[222,48],{bend:.16,c:'b'}); text(330,160,'the address of each place',{size:14,c:'soft'})
```

You can print an address. It is a number, written in hexadecimal, and it tells you nothing about the value:

```go run vary
price := 40
fmt.Println(&price)
```

## Let a function change your value | a shared place | hand over &x, and *p = ... changes x

```go run type
func raise(price *int, by int) {
	*price = *price + by
}

tea := 40
raise(&tea, 5)
fmt.Println(tea)
```

Compare this with the function that could not change `tea`. The rule has not changed: Go still copies the argument. But now the argument is an address, and a copied address leads to the same place.

The `&` in the call is useful for the reader. It says: look out, `tea` may be different after this line.

::: watch Two cards, one house
```go run
a := 1
p := &a
q := p
*q = 9
b := 2
p = &b
*p = 7
fmt.Println(a, b, *q)
```
@ 3 | a, *p, *q | `q := p` copied the card, not the house.
@ 4 | a, *p, *q | Written through `q`, seen through `p` and in `a`.
@ 6 | a, *p, *q | `p` now holds the address of `b`. `a` and `q` did not notice.
@ 7 | a, b, *q | This changes `b` only.
:::

## A pointer may lead nowhere | nil | no address yet, so ask before you follow

The zero value of a pointer is `nil`: a card with nothing written on it. That is useful when something may be missing. But you cannot follow it:

```go panic="nil pointer dereference"
var p *int
fmt.Println(p == nil)
fmt.Println(*p)
```

The program stops at once, and that is good: it did not read from a random place. When a pointer can be `nil`, ask first: `if p != nil`.

## A pointer in one step | new | new(40) makes a place and gives its address

You cannot write `&40`, because a bare number has no address. `new` makes a variable without a name, puts a value in it, and gives you the pointer:

```go run
discount := new(40 / 2)
fmt.Printf("%T %d\n", discount, *discount)

empty := new(int)
fmt.Println(*empty)
```

With a type in the brackets, you get the zero value of that type. With a value in the brackets, you get that value. The second form came with Go 1.26. In older code you will find a helper variable or a small function in its place.

::: note What a Go pointer cannot do
In C you can add 1 to a pointer and land on the next value, or on something that is not yours. Go does not allow it. A Go pointer leads to a real value or is `nil`. This prevents a whole family of errors and security holes, and it lets the [garbage collector](@garbage-collector) know what is still in use. (The package `unsafe` can get around the rule. Its name is a warning.)
:::

::: trap Moving the card, not painting the house
```go run
func reset(p *int) {
	zero := 0
	p = &zero
}

count := 12
reset(&count)
fmt.Println(count)
```

`p = &zero` wrote a new address on the function's own copy of the card. The house was never touched. To change the value, there must be a star on the left: `*p = 0`.
:::

::: predict What is printed?
```go run
x := 1
p := &x
y := *p
*p = 5
fmt.Println(x, y)
```
---
`y := *p` followed the pointer and copied the value it found, 1. After that, `y` has its own place. The line `*p = 5` changed `x`.
:::

::: exercise Swap through pointers
Write `swap(a, b *int)` that exchanges two values of the caller.
---
```go run
func swap(a, b *int) {
	*a, *b = *b, *a
}

left, right := 1, 2
swap(&left, &right)
fmt.Println(left, right)
```

Without the stars you would swap the two cards inside the function, and the caller would see nothing.
:::

::: quiz `p := &x`, then `q := p`. How many places in memory hold the value of `x`?
- [x] One, and both pointers lead to it
- [ ] Two, one for each pointer
- [ ] Three, for x, p and q
---
Copying a pointer copies the address only. `p` and `q` need a little memory of their own, but what they hold is where `x` is, not its value.
:::
