---
title: "Zero values: nothing is ever random"
key: Zero value
lead: Go sets every new variable to a known first value, zero or empty. Good types make that first value useful, so you can start without preparing anything.
hook: "A new variable is like a hotel room: it is cleaned before you get the key, and nothing of the last guest is left inside."
roots: bytes, trust
links: "variables: var without a first value; maps: the one that needs make before you write; mutex: a lock that works from the first moment; json: how to tell 0 from not given when a message arrives"
terms: "zero value = the value a variable has when you give it none; nil = the zero value of pointers, slices, maps, functions, channels and interfaces; initialise = to give a variable its first value"
docs: "The zero value | https://go.dev/ref/spec#The_zero_value; Make the zero value useful, in Effective Go | https://go.dev/doc/effective_go#allocation_new; Go maps in action | https://go.dev/blog/maps"
---
```scene alt="Mo stands with a broom beside a cabinet of clean drawers marked 0, empty text, false and nil. Tara gets the key."
ground(204); cabinet(100,62,[['int      0','y'],['string  ""','w'],['bool false','w'],['*int   nil','w']],{w:104,rh:31}); line(108,186,108,203); line(196,186,196,203); person(262,202,{who:'mo',look:'l',mood:'happy',pose:'give',say:'All clean'}); line(290,110,304,192,{sw:3}); path('M296 190L312 188L316 203H294Z',{fill:'s'}); const t=person(46,202,{who:'tara',look:'r',pose:'give',mood:'happy'}); key(t.hr[0]-6,t.hr[1]-10)
```

::: why
Memory is used again and again. The bytes that your new variable gets may have held a password a moment ago, or part of a photo. In some languages you see those old bytes if you forget to write a first value, and the program does something different each day. Go does not allow this: before you get a place, it is filled with zeros. So every type needs a meaning for "all bits are zero".
:::

## Every type has one | zero value | 0, empty text, false, nil

```go run type
type Booking struct {
	Name  string
	Seats int
	Paid  bool
	Table *int
}

var b Booking
fmt.Printf("%+v\n", b)
fmt.Println(b.Name == "", b == Booking{})
```

| type | zero value |
|---|---|
| numbers | `0` |
| `string` | `""`, a text of length 0 |
| `bool` | `false` |
| pointer, slice, map, function | `nil` |
| struct, array | every field or element has its own zero value |

## Ready without preparation | useful at once | choose names so that zero is right

A good type works from the first moment. You have already used one: a `strings.Builder` needs no start and no setup.

```go run
var text strings.Builder
text.WriteString("ready")

var visitors int
visitors++

var longest string
for _, name := range []string{"Om", "Kabir", "Zoya"} {
	if len(name) > len(longest) {
		longest = name
	}
}
fmt.Println(text.String(), visitors, longest)
```

You can plan for this in your own types. Choose the name of a `bool` so that `false` is the normal case. Then nobody has to remember to set it:

```go run hl=3
type Server struct {
	Name  string
	Quiet bool // zero value: writes a log, which is what most people want
}

s := Server{Name: "shop"}
fmt.Println("log is on:", !s.Quiet)
```

If the field were called `Logging`, everybody would have to switch it on, and somebody would forget.

## Nil slice, nil map | nil list, nil map | a nil slice can grow, a nil map cannot

Two of the zero values deserve a closer look. A slice is a list, and a **map** finds a value by a key, such as a price by its name. Both get their own lessons soon ([slices](@slices), [maps](@maps)). When nobody has filled them, both are `nil`, and both can be read as empty:

```go run type
var names []string
var stock map[string]int
fmt.Println(len(names), len(stock))
fmt.Println(stock["tea"])

names = append(names, "Asha")
fmt.Println(names)
```

`append` gives back a list, so it can make a new one when there is none. Writing to a map is different: the map has to exist already.

::: trap Writing to a map that is not there
```go panic="assignment to entry in nil map"
var stock map[string]int
stock["tea"] = 40
```

Make it first, with `stock := map[string]int{}` or `make(map[string]int)`. This happens often with a map inside a struct: the struct is ready, but its map is still `nil`.
:::

## Zero, or not known? | 0 or not given? | if it matters, use a pointer or a bool

A temperature of 0 is a real temperature. "Nobody measured it" is something else, but an `int` shows 0 for both. When the difference matters, say it in the type:

```go run
func describe(celsius *int) string {
	if celsius == nil {
		return "not measured"
	}
	return fmt.Sprint(*celsius, " degrees")
}

fmt.Println(describe(nil))
fmt.Println(describe(new(0)))
```

A pointer has one value more than the number itself: `nil`. The other way is a second field, such as `Measured bool`. Use neither if zero and "not given" mean the same for you.

::: predict What is printed?
```go run
type Score struct {
	Points int
	Best   *int
}

s := new(Score)
s.Points += 10
fmt.Println(s.Points, s.Best == nil)
```
---
`new(Score)` makes a score whose fields all have their zero values. Points start at 0 and grow to 10, and nobody set `Best`, so it is `nil`.
:::

::: exercise A counter that needs no start
Make a struct `Average` with two `int` fields. Write `add(a *Average, n int)` and `result(a Average) int`. `var a Average` should work without any setup, and `result` must not divide by 0.
---
```go run
type Average struct {
	Sum, Count int
}

func add(a *Average, n int) {
	a.Sum += n
	a.Count++
}

func result(a Average) int {
	if a.Count == 0 {
		return 0
	}
	return a.Sum / a.Count
}

var a Average
fmt.Println(result(a))
add(&a, 10)
add(&a, 20)
fmt.Println(result(a))
```

`add` changes the original, so it takes a pointer. `result` only looks.
:::

::: quiz Which line stops the program? `s` is a nil slice and `m` is a nil map.
- [ ] `fmt.Println(len(s), len(m))`
- [x] `m["tea"] = 40`
- [ ] `s = append(s, 40)`
---
Reading from a nil map is fine, and `append` makes a new array when there is none. Only writing into a map that does not exist has nowhere to go.
:::
