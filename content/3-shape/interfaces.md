---
title: "Interfaces: what a thing can do"
key: Interface
lead: An interface is a list of methods. Every type that has them fits, without saying so. Inside, an interface value is two words, and those two words explain its most famous trap.
hook: "A socket does not ask whether you bring a lamp or a radio. It asks one thing: does the plug fit?"
roots: change, bytes
links: "methods: the method set decides who fits; errors: error is an interface with one method; fakes: a test hands in a stand-in that fits the same socket; layers: a backend is cut into parts at its interfaces; http-server: every web handler in Go fits one small interface"
terms: "interface = a type that lists methods and accepts every value that has them; dynamic type = the real type of the value inside an interface; type assertion = asking an interface value for the real type inside, x.(T); type switch = a switch on the real type inside; any = the interface with no methods, which every value fits"
docs: "Interface types, Go specification | https://go.dev/ref/spec#Interface_types; Why is my nil error value not equal to nil? | https://go.dev/doc/faq#nil_error"
---
```scene alt="Kabir holds a plug in front of a wall socket. Behind him wait a lamp, a radio and a fan. All three have the same plug."
ground(204); line(22,40,22,204,{c:'dim'}); box(26,92,44,48,'',{fill:'w'}); dot(41,116,3.4); dot(55,116,3.4); person(128,202,{who:'kabir',look:'l',mood:'happy',hr:[92,117]}); box(78,107,15,20,'',{fill:'y',r:3}); path('M78 112H72M78 122H72'); path('M93 112C112 14 176 14 205 62',{c:'b'}); const plug=(x,y)=>{box(x,y,13,16,'',{fill:'y',r:3}); path(`M${x} ${y+4}H${x-7}M${x} ${y+12}H${x-7}`)}; path('M204 60H240L233 30H211Z',{fill:'w'}); path('M222 60V74M208 75H236'); box(214,98,56,30,'',{fill:'w'}); ring(229,113,8,8); line(244,108,262,108); line(244,116,262,116); line(262,98,272,82); string([214,120],[190,128],{sag:8}); plug(178,120); ring(246,160,18,18,{fill:'w'}); path('M246 160L246 144M246 160L232 168M246 160L260 168M246 178V196M232 197H260'); string([232,196],[196,186],{sag:4}); plug(184,178)
```

::: why
Code changes, and most changes are swaps: another place to store, another way to send, a stand-in for a test. If a function asks for one exact type, every swap means editing the function too. But what does it really need? Usually not the type, only one or two things that the type can do. When you ask for the **ability** and not for the type, the function stays as it is while everything behind it changes.
:::

## Ask for an ability | can do | a list of methods, no data

```go run type
type Priced interface {
	Price() int
}

type Book struct {
	Title string
	Cents int
}

func (b Book) Price() int { return b.Cents }

type Ticket struct{ Seat string }

func (t Ticket) Price() int { return 900 }

func total(items []Priced) int {
	sum := 0
	for _, it := range items {
		sum += it.Price()
	}
	return sum
}

fmt.Println(total([]Priced{Book{"Go", 3500}, Ticket{"12A"}}))
```

`total` knows nothing about books or tickets. A type that you write next year will work with it, if it has a `Price`.

## Nobody signs up | no signing up | has the methods, so it fits

`Book` never mentions `Priced`. The compiler compares the [method set](@methods) with the list, and that is all. So you can write an interface for types that existed before it, even for types from other packages.

If something is missing, the compiler names it:

```go error="Price has pointer receiver"
type Priced interface{ Price() int }

type Book struct{ Cents int }

func (b *Book) Price() int { return b.Cents }

var p Priced = Book{3500}
fmt.Println(p.Price())
```

Here only a `*Book` has the method. `&Book{3500}` fits, `Book{3500}` does not.

One interface you already use: `fmt.Println` looks whether a value has a method `String() string`, and prints what it returns.

```go run
type Seat struct {
	Row  int
	Side string
}

func (s Seat) String() string { return fmt.Sprintf("%d%s", s.Row, s.Side) }

fmt.Println(Seat{12, "A"})
```

## Two words inside | type and data | nil only when both are empty

An interface value needs to know two things: which real type is in there, so that it finds the right method, and where the data is. It stores one word for each.

```scene w=640 h=162 alt="Three interface values, each with two halves. The first holds no type and no data and is nil. The second holds type Book and points to its data. The third holds type pointer to Book and a nil pointer, and is not nil." cap="Two words. Only the first one is `nil`."
const v=(x,a,b,f)=>{box(x,40,84,36,a,{mono:true,size:13,fill:f}); box(x+84,40,64,36,b,{mono:true,size:13}); text(x+42,30,'type',{size:13,c:'soft'}); text(x+116,30,'data',{size:13,c:'soft'})}; v(24,'nil','nil','p'); text(98,110,'nothing in it',{size:15}); text(98,132,'== nil',{size:14,mono:true,c:'g'}); v(232,'Book','','y'); arrow([348,58],[348,98]); box(300,100,96,28,'3500',{mono:true,size:14,fill:'w'}); text(348,150,'!= nil',{size:14,mono:true,c:'soft'}); v(470,'*Book','nil','r'); text(556,110,'a type, but no data',{size:15}); text(556,132,'!= nil',{size:14,mono:true,c:'r'})
```

::: watch What the interface holds
```go run
type Book struct{ Cents int }

func (b *Book) Price() int { return b.Cents }

type Priced interface{ Price() int }

var p Priced
p = &Book{3500}
fmt.Println(p.Price())
var lost *Book
p = lost
fmt.Println(p == nil)
```
@ 7 | fmt.Sprintf("%T", p), p == nil | Both words are empty.
@ 8 | fmt.Sprintf("%T", p), p == nil | Now it knows a type and has data.
@ 9 | p.Price() | The type leads to the right method.
@ 11 | fmt.Sprintf("%T", p), p == nil | The data is a nil pointer, but the type is still there. So `p` is **not** nil.
:::

## Look at the real type | type switch | x.(type) finds what is inside

Sometimes you need to know. A type switch asks, and gives you the value with its real type:

```go run
func describe(v any) string {
	switch x := v.(type) {
	case nil:
		return "nothing"
	case int:
		return fmt.Sprint("a number, and one more is ", x+1)
	case fmt.Stringer:
		return "it can say its name: " + x.String()
	default:
		return fmt.Sprintf("something else: %T", x)
	}
}

fmt.Println(describe(41))
fmt.Println(describe(3 * time.Second))
fmt.Println(describe([]string{"a"}))
```

`any` is the interface with no methods, so everything fits. That also means it tells you nothing. `fmt.Stringer` is the name of the interface with `String() string`, and a duration has that method. For one single type, ask `n, ok := v.(int)`. If you leave out `ok` and the type is wrong, the program panics.

::: trap An error that is not nil
`error` is an interface too: anything with a method `Error() string`. This function returns "no problem", and the caller sees a problem.

```go run hl=6,10
type TooBig struct{ Limit int }

func (e *TooBig) Error() string { return fmt.Sprint("more than ", e.Limit) }

func check(n int) error {
	var problem *TooBig
	if n > 10 {
		problem = &TooBig{10}
	}
	return problem
}

err := check(3)
fmt.Println(err != nil)
fmt.Printf("%T\n", err)
```

`return problem` packs a nil pointer into an interface: a type, but no data. Declare results as `error`, and when nothing is wrong write `return nil`.
:::

::: predict Does it compile?
```go run
type Quacker interface{ Quack() string }

type Robot struct{}

func (Robot) Quack() string { return "beep" }

var q Quacker = Robot{}
fmt.Println(q.Quack())
```
---
Yes. The method set fits, and Go asks for nothing else. Whether a robot *should* pass as a duck is a question that the compiler cannot answer. An interface checks names and types, not meaning. The meaning goes into the comment above the interface.
:::

::: exercise Areas
Write an interface `Shape` with `Area() float64`, two types that fit, and a function `largest(shapes []Shape) Shape`. What should it return for an empty list?
---
```go run
type Shape interface{ Area() float64 }

type Square struct{ Side float64 }

func (s Square) Area() float64 { return s.Side * s.Side }

type Circle struct{ R float64 }

func (c Circle) Area() float64 { return math.Pi * c.R * c.R }

func largest(shapes []Shape) Shape {
	var best Shape
	for _, s := range shapes {
		if best == nil || s.Area() > best.Area() {
			best = s
		}
	}
	return best
}

fmt.Printf("%T\n", largest([]Shape{Square{2}, Circle{1.5}}))
fmt.Println(largest(nil) == nil)
```

For an empty list, `best` was never set, so both words are empty and it is a true nil.
:::

::: quiz When is an interface value equal to nil?
- [x] When it holds neither a type nor data
- [ ] When the pointer inside it is nil
- [ ] When the type inside has no methods
---
A nil pointer inside still brings its type along. Then the first word is set, and the comparison with `nil` is false.
:::
