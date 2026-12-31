---
title: "Value or pointer: a copy or the original?"
key: Copy or share
lead: Every time you hand something to a function, you choose. A copy is private and safe. A pointer shares the original. Here is how to choose, and how to measure when you are not sure.
hook: "Give a photocopy to someone who should read the contract, and the original to someone who should sign it."
roots: bytes, change
links: "pointers: the tool for sharing; methods: the same choice for the value in front of the dot; slices: small values that already share; data-races: what sharing costs when many things happen at once"
terms: "shallow copy = a copy of the value itself, while pointers inside it still lead to the same things; benchmark = a measurement that runs a piece of code many times to find out how long it takes"
docs: "When are parameters passed by value? | https://go.dev/doc/faq#pass_by_value; Go code review comments: Pass values | https://go.dev/wiki/CodeReviewComments#pass-values"
---
```scene alt="Dev gives a copy of a contract to Om, who only reads it, and holds the original, which Tara signs with a pen."
ground(204); person(160,202,{who:'dev',pose:'both',mood:'happy'}); person(46,202,{who:'om',look:'r',pose:'read',mood:'calm'}); paper(82,108,42,54,4,{fill:'w'}); text(103,98,'copy',{size:14.5,c:'soft'}); paper(197,108,42,54,3,{fill:'y'}); text(218,98,'original',{size:14.5}); person(284,202,{who:'tara',look:'l',mood:'happy',hr:[244,150]}); path('M244 150L230 156',{sw:3}); path('M206 154C210 146 214 160 220 152C222 149 226 156 230 156',{c:'b',sw:2}); text(46,38,'reads',{size:15}); text(284,38,'signs',{size:15})
```

::: why
A function can only work with what it is given, and Go always gives it a copy. If you hand over the value itself, the function has its own, and nobody else can be surprised by what it does. If you hand over an address, both sides see the same thing, and both can change it. Neither is better. Copying costs time that grows with the size. Sharing costs thinking, because now you have to know who changes what, and when.
:::

## A copy is one level deep | shallow copy | fields are copied, not what they point to

```go run type
type Table struct {
	Seats int
	Guest *string
}

name := "Asha"
a := Table{Seats: 2, Guest: &name}
b := a
b.Seats = 6
*b.Guest = "Ravi"
fmt.Println(a.Seats, *a.Guest)
```

The number was copied, so `a` still has 2 seats. The pointer was copied too, but both copies lead to the same name. So the guest of `a` has changed as well.

```scene w=640 h=170 alt="Two tables, a and b, each with its own number of seats. The guest field of both points to one shared name." cap="Copied: everything inside the box. Shared: what the arrows lead to."
box(40,40,170,96,'',{fill:'w'}); box(430,40,170,96,'',{fill:'w'}); text(125,30,'a',{mono:true,size:18}); text(515,30,'b',{mono:true,size:18}); text(56,72,'Seats  2',{mono:true,size:15.5,anchor:'start'}); text(446,72,'Seats  6',{mono:true,size:15.5,anchor:'start'}); text(56,114,'Guest',{mono:true,size:15.5,anchor:'start'}); text(446,114,'Guest',{mono:true,size:15.5,anchor:'start'}); box(272,90,96,40,'"Ravi"',{mono:true,size:16,fill:'y'}); dot(130,109,4); dot(520,109,4); arrow([130,109],[268,109]); path('M520 109V152H320V134'); path('M315 142L320 133L325 142')
```

Remember this picture when you meet [slices](@slices) and [maps](@maps): they contain a pointer too, so a copy of them shares its elements.

## Must it change the original? | the first question | yes: pointer. no: start with a value

```go run
type Booking struct {
	Name string
	Paid bool
}

func markPaid(b *Booking) {
	b.Paid = true
}

func label(b Booking) string {
	return "Booking for " + b.Name
}

b := Booking{Name: "Zoya"}
markPaid(&b)
fmt.Println(label(b), b.Paid)
```

You can read the intention in the first line of each function. `*Booking` says "I may change it". `Booking` says "I only want to look". That is worth more than a few saved bytes.

## Is it large? Measure | measure | small copies are cheap, large ones are not

"Pointers are faster" is a belief. Let us ask the machine. `testing.Benchmark` runs a function as often as needed and reports the time per run, in nanoseconds (billionths of a second). `//go:noinline` tells the compiler to make a real call each time, so that we measure the copying. (The codes in `Printf` only line up the numbers.)

```go run vary
type Small struct{ v [3]int64 }
type Large struct{ v [1024]int64 }

//go:noinline
func smallCopy(s Small) int64 { return s.v[0] }

//go:noinline
func smallShare(s *Small) int64 { return s.v[0] }

//go:noinline
func largeCopy(l Large) int64 { return l.v[0] }

//go:noinline
func largeShare(l *Large) int64 { return l.v[0] }

func measure(name string, f func()) {
	r := testing.Benchmark(func(b *testing.B) {
		for b.Loop() {
			f()
		}
	})
	t := float64(r.T.Nanoseconds()) / float64(r.N)
	fmt.Printf("%-24s %6.1f ns\n", name, t)
}

s, l := Small{}, Large{}
measure("24 bytes, copy", func() { smallCopy(s) })
measure("24 bytes, pointer", func() { smallShare(&s) })
measure("8192 bytes, copy", func() { largeCopy(l) })
measure("8192 bytes, pointer", func() { largeShare(&l) })
```

For 24 bytes there is next to no difference. For 8192 bytes the copy costs clearly more. Most structs in a normal program are small, so size is seldom the reason for a pointer. And a pointer has a price of its own: the value may have to live on the [heap](@stack-heap), where it makes work for the garbage collector.

::: idea How to choose
Must the function change the original? **Pointer.** Is the value very large, and did you measure that it matters? **Pointer.** Can it be missing? A pointer can be `nil`. In all other cases: **value**. If one type is used in both ways, choose one and stay with it.
:::

::: trap The loop hands you copies
```go run
type Booking struct {
	Name string
	Paid bool
}

list := []Booking{{Name: "Asha"}, {Name: "Om"}}
for _, b := range list {
	b.Paid = true
}
fmt.Println(list)

for i := range list {
	list[i].Paid = true
}
fmt.Println(list)
```

In the first loop, `b` is a copy of each element, so the marks were lost. In the second, `list[i]` is the element itself.
:::

::: predict Who is changed?
```go run
type Cup struct{ Sips int }

func drink(c *Cup) { c.Sips-- }

mine := Cup{Sips: 10}
yours := mine
drink(&mine)
drink(&mine)
fmt.Println(mine.Sips, yours.Sips)
```
---
`yours := mine` made a second cup. After that, `drink` got the address of `mine` twice. So one cup has 8 sips left, the other still 10.
:::

::: exercise Old and new
Write `withSeats(b Booking, n int) Booking`, which returns a booking with a new number of seats and leaves the old one as it was. Then show that both exist.
---
```go run
type Booking struct {
	Name  string
	Seats int
}

func withSeats(b Booking, n int) Booking {
	b.Seats = n
	return b
}

old := Booking{Name: "Kabir", Seats: 2}
updated := withSeats(old, 4)
fmt.Println(old, updated)
```

The parameter is already a copy, so the function may change it and give it back. This style needs no pointer at all.
:::

::: quiz A function only reads a struct with three small fields. What should it take?
- [ ] A pointer, because pointers are always faster
- [ ] A pointer, because structs cannot be copied
- [x] The value, because the copy is cheap and nobody can be surprised
---
A few dozen bytes are copied in next to no time. And the caller knows without reading further that the struct is unchanged.
:::
