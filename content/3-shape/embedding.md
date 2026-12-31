---
title: "Embedding: build from parts"
key: Embedding
lead: Put a type into a struct without a field name, and its fields and methods can be used from the outside. That is borrowing, not inheritance, and the difference matters.
hook: "You press the button on the phone. The camera inside takes the picture, and it does not know that it lives in a phone."
roots: change
links: "structs: an embedded type is a field like any other; interfaces: borrowed methods count, so the outer type fits too; mutex: why a lock should not be embedded in a public type; middleware: wrapping one part and passing the rest through"
terms: "embedded field = a struct field written with a type and no name; promoted method = a method of the inner value that you can call on the outer one; composition = building a type out of other types as parts"
docs: "Embedding, Effective Go | https://go.dev/doc/effective_go#embedding; Struct types, Go specification | https://go.dev/ref/spec#Struct_types"
---
```scene alt="Tara presses a button on a big phone. Inside the phone sits a camera, drawn as a part of its own, that takes a picture."
ground(204); person(74,202,{who:'tara',look:'r',mood:'happy',hr:[118,112]}); box(124,44,150,158,'',{fill:'w',r:14}); box(118,102,10,24,'',{fill:'r',r:3}); box(150,86,98,68,'',{fill:'y',r:8}); path('M176 86L182 74H214L220 86',{fill:'y'}); ring(199,120,23,23,{fill:'b'}); ring(199,120,11,11,{fill:'k'}); dot(238,98,3.4); path('M128 114H150',{c:'r',dash:true}); text(199,176,'Camera',{mono:true,size:15}); text(199,64,'Phone',{mono:true,size:15}); spark(284,84,12)
```

::: why
New types often need what an existing type can do, plus a little more. Copying the code means that a fault is repaired in one place and stays in the other. Many languages answer with inheritance: the new type **is a** kind of the old one, and may replace pieces deep inside it. Then a change in the parent can break children that its author never saw. Go took the smaller tool: you build a type out of parts, and the parts stay whole.
:::

## A field without a name | promoted | use the inner part from outside

```go run type
type Camera struct{ Photos int }

func (c *Camera) Shoot() { c.Photos++ }

type Phone struct {
	Camera
	Number string
}

p := Phone{Number: "555-0134"}
p.Shoot()
p.Shoot()
fmt.Println(p.Photos, p.Camera.Photos)
```

`Camera` stands in the struct with no field name. It is an ordinary field whose name is its type, so `p.Camera` works. In addition, its fields and methods are **promoted**: `p.Shoot()` is a short way to write `p.Camera.Shoot()`.

## The inner part stays itself | not inheritance | the receiver is the inner value

When you call `p.Shoot()`, the receiver is the `Camera`, not the `Phone`. The camera cannot see the number of the phone, and it does not know that there is one.

A `Phone` is also not a `Camera`. A function that wants a camera must get the camera:

```go error="cannot use p (variable of struct type Phone) as Camera value"
type Camera struct{ Photos int }

type Phone struct{ Camera }

func album(c Camera) {
	fmt.Println(c.Photos)
}

var p Phone
album(p)
```

`album(p.Camera)` says what you mean. If you want a function that takes both, ask for an [interface](@interfaces).

## The outer name wins | outer wins | the shorter path is chosen

If both have a method with the same name, the one with the shorter path is used. The inner one is still there, by its full path. That is how you add something to an existing method.

```go run hl=10-13
type Camera struct{ Photos int }

func (c *Camera) Shoot() { c.Photos++ }

type Phone struct {
	Camera
	Battery int
}

func (p *Phone) Shoot() {
	p.Battery -= 2
	p.Camera.Shoot()
}

p := &Phone{Battery: 50}
p.Shoot()
fmt.Println(p.Photos, p.Battery)
```

## Borrowed methods count | fits interfaces | promoted methods fill the list

Promoted methods belong to the method set of the outer type. So `*Phone` fits every interface that `*Camera` fits. You can also embed an **interface**: then the struct has its methods, and you decide at run time who does the work.

```go run
type Logged struct {
	io.Writer
	Calls int
}

func (l *Logged) Write(p []byte) (int, error) {
	l.Calls++
	return l.Writer.Write(p)
}

out := &Logged{Writer: os.Stdout}
fmt.Fprintln(out, "hello")
fmt.Fprintln(out, "again")
fmt.Println("calls:", out.Calls)
```

Interfaces are combined in the same way. `io.ReadWriter` is `Reader` and `Writer`, embedded in one interface.

::: trap You borrow more than you wanted
```go run
type Meeting struct {
	time.Time
	Title string
}

m := Meeting{time.Date(2027, 3, 1, 9, 30, 0, 0, time.UTC), "Planning"}
fmt.Println(m)
```

Where is the title? `time.Time` has a method `String`, so now `Meeting` has it too, and `fmt.Println` uses it. The same happens with the JSON methods of `time.Time`. Embed only when **every** method of the part makes sense on the whole. Otherwise give the field a name: `Start time.Time`.
:::

::: predict Which sound?
```go run
type Animal struct{}

func (a Animal) Sound() string { return "..." }

func (a Animal) Speak() string { return "It says " + a.Sound() }

type Dog struct{ Animal }

func (d Dog) Sound() string { return "Woof" }

fmt.Println(Dog{}.Sound())
fmt.Println(Dog{}.Speak())
```
---
`Speak` is promoted, but it runs with an `Animal` as its receiver, and `a.Sound()` is the sound of the animal. In a language with inheritance you might get "It says Woof". In Go the inner part never calls outward. If `Speak` should work with any sound, let it take an interface with `Sound() string`.
:::

::: exercise A stack you can only push and pop
`type Stack struct{ items []string }` keeps its slice in a field with a name. Write `Push` and `Pop`. Then say why it would be a bad idea to make the slice reachable from outside, for example as an embedded type with its own methods.
---
```go run
type Stack struct{ items []string }

func (s *Stack) Push(x string) { s.items = append(s.items, x) }

func (s *Stack) Pop() (string, bool) {
	if len(s.items) == 0 {
		return "", false
	}
	last := s.items[len(s.items)-1]
	s.items = s.items[:len(s.items)-1]
	return last, true
}

var s Stack
s.Push("a")
s.Push("b")
fmt.Println(s.Pop())
fmt.Println(s.Pop())
fmt.Println(s.Pop())
```

A stack promises an order: last in, first out. If callers can reach the slice, they can break that promise. Embedding is for parts that you want to show, and a named field is for parts that you want to keep.
:::

::: quiz `Phone` embeds `Camera`. What is the receiver when you call `phone.Shoot()`, a method of `Camera`?
- [ ] The phone, because it was called on the phone
- [x] The camera inside the phone
- [ ] A new camera, made for the call
---
The call is short for `phone.Camera.Shoot()`. The camera does its work and never learns that it is part of a phone.
:::
