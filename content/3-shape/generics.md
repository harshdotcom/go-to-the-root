---
title: "Generics: write once, fill in the type"
key: Generics
lead: A generic function has a gap where a type goes. You write the code once, the compiler fills the gap and still checks everything.
hook: "One stencil, many colours. The shape stays, and you choose what goes through it."
roots: change
links: "interfaces: the other way to write code for many types; iterators: iter.Seq is a generic type; maps: maps.Keys works for every map because it is generic; caching: a cache is a generic container that you will write yourself"
terms: "type parameter = a placeholder for a type, written in square brackets; constraint = an interface that says which types may fill the gap; type inference = the compiler finds the type by looking at the arguments; comparable = the constraint for types that work with ==; generic method = a method with its own type parameters, new in Go 1.27"
docs: "When to use generics | https://go.dev/blog/when-generics; Go 1.27 release notes | https://go.dev/doc/go1.27; Type parameters, Go specification | https://go.dev/ref/spec#Type_parameter_declarations"
---
```scene alt="Om holds up a sheet with a star cut out of it. Next to it are three stars in three colours, all of the same shape."
ground(204); const star=(x,y,r,o)=>{let d='';for(let i=0;i<10;i++){const q=i%2?r*.45:r,g=-Math.PI/2+i*Math.PI/5;d+=(i?'L':'M')+(x+Math.cos(g)*q).toFixed(1)+' '+(y+Math.sin(g)*q).toFixed(1)} path(d+'Z',o)}; person(52,202,{who:'om',look:'r',mood:'happy',hr:[84,122]}); box(84,72,82,82,'',{fill:'s'}); star(125,114,28,{fill:'p',dash:true}); star(214,62,26,{fill:'y'}); star(272,112,26,{fill:'b'}); star(214,162,26,{fill:'g'}); text(125,176,'[T]',{mono:true,size:17})
```

::: why
You wrote a function that finds the largest `int`. Then you need one for `float64`, then for `string`. The three bodies are the same letter for letter, and a fault in one is a fault in all three. Copying is one way out. The other is `any`, which accepts everything: then the compiler can no longer help you, and mistakes come out when the program runs. What you want is one body, and the compiler still knowing the exact type at every call.
:::

## A gap for a type | [T any] | write once, the compiler fills it

```go run type
func Last[T any](items []T) (T, bool) {
	if len(items) == 0 {
		var zero T
		return zero, false
	}
	return items[len(items)-1], true
}

name, ok := Last([]string{"Asha", "Ravi"})
fmt.Println(strings.ToUpper(name), ok)

n, ok := Last([]int{3, 5, 8})
fmt.Println(n+1, ok)
```

`T` is a **type parameter**: a name for a type that is not known yet. `any` says that every type is welcome. You could write `Last[string](...)`, but the compiler sees the argument and works it out. `name` is a real `string` and `n` a real `int`, so `strings.ToUpper` and `+` work.

`var zero T` is the way to get the [zero value](@zero-values) of a type that you do not know.

## What must T be able to do? | constraint | the list of types that may come

With `any` you can store, copy and pass on a value, and not much more:

```go error="cannot use operator >"
func Larger[T any](a, b T) T {
	if a > b {
		return a
	}
	return b
}

fmt.Println(Larger(3, 5))
```

Some types have no `>`. So the gap needs a **constraint**, an interface that says which types may come:

```go run hl=1-3
type Number interface {
	~int | ~float64
}

func Sum[T Number](items []T) T {
	var sum T
	for _, x := range items {
		sum += x
	}
	return sum
}

type Cents int

func Largest[T cmp.Ordered](first T, rest []T) T {
	best := first
	for _, x := range rest {
		if x > best {
			best = x
		}
	}
	return best
}

fmt.Println(Sum([]Cents{350, 1200}))
fmt.Println(Largest("fig", []string{"pear", "kiwi"}))
```

`~int` means `int` and every type that is built on it, such as `Cents`. You will meet two ready constraints most often: `cmp.Ordered` for everything that has `<`, and `comparable` for everything that has `==`, which is what a map key needs.

## Types with a gap | containers | one Set[T] for all key types, with methods

Types can have the gap too. The standard library has no set, but a map makes one:

```go run
type Set[T comparable] map[T]struct{}

func (s Set[T]) Add(x T) { s[x] = struct{}{} }

func (s Set[T]) Has(x T) bool {
	_, ok := s[x]
	return ok
}

seen := Set[string]{}
seen.Add("asha")
fmt.Println(seen.Has("asha"), seen.Has("ravi"))
```

New in Go 1.27: a method may have type parameters of its own. `Map` below turns a list of `T` into a list of any other type. Before, this had to be a function outside the type.

```go run hl=3
type List[T any] []T

func (l List[T]) Map[U any](f func(T) U) List[U] {
	out := make(List[U], 0, len(l))
	for _, x := range l {
		out = append(out, f(x))
	}
	return out
}

words := List[string]{"go", "root", "map"}
sizes := words.Map(func(s string) int { return len(s) })
fmt.Println(sizes)
```

A method inside an [interface](@interfaces) still cannot have its own type parameters, and a generic method does not help a type to fit an interface.

## Generic or interface? | same body? | same code: generic. same ability: interface

- The code is **the same** for all types, letter for letter: use a type parameter. Containers, and work on slices and maps.
- Each type does it **in its own way** behind the same name: use an interface. `Price()` of a book and of a ticket.

If all you do with a value is to call its methods, `func save(w io.Writer)` is shorter and clearer than `func save[W io.Writer](w W)`.

::: idea Start without
Write the code for the one type you need. When you are about to write the same body a second or third time, and only the types differ, add the type parameter. And look first in `slices` and `maps`: `slices.Contains`, `slices.Max`, `slices.SortFunc` and many others are waiting there.
:::

::: trap One T is one type
```go error="mismatched types untyped int and untyped string"
func Pair[T any](a, b T) []T { return []T{a, b} }

fmt.Println(Pair(1, "one"))
```

Both arguments share the same gap, so they must have the same type. If they may differ, you need two: `[A, B any]`. And if you want a list of mixed things, say so: `Pair[any](1, "one")`.
:::

::: predict What is T?
```go run
func Kind[T any](x T) string { return fmt.Sprintf("%T", x) }

type Cents int

fmt.Println(Kind(3), Kind(3.0), Kind(Cents(3)), Kind([]Cents{3}))
```
---
The compiler takes the type of the argument. An untyped number becomes its default type, as in `x := 3`. `Cents` stays `Cents`, although it is built on `int`.
:::

::: exercise Keep some
Write `Keep[T any](items []T, ok func(T) bool) []T`, which returns the elements for which `ok` says true. Try it with numbers and with names.
---
```go run
func Keep[T any](items []T, ok func(T) bool) []T {
	var out []T
	for _, x := range items {
		if ok(x) {
			out = append(out, x)
		}
	}
	return out
}

fmt.Println(Keep([]int{1, 2, 3, 4}, func(n int) bool { return n%2 == 0 }))
fmt.Println(Keep([]string{"Asha", "Om"}, func(s string) bool { return len(s) > 2 }))
```

The rule comes in as a [function value](@closures), so `T` can stay `any`: `Keep` itself never looks into an element.
:::

::: quiz A function should work with files, network connections and test buffers, and only calls `Write` on them. What fits best?
- [ ] A type parameter `[T any]`
- [x] A parameter of type `io.Writer`
- [ ] One function for each type
---
Each of them does `Write` in its own way, and the function needs only the ability. That is what an interface says. Type parameters are for code that is the same for every type.
:::
