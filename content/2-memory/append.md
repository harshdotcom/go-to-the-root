---
title: "Append: how a list grows"
key: Append
lead: An array cannot grow, and yet lists do. Append writes into the free room behind a slice, and when there is none, it moves everything to a larger array.
hook: "Append is like a family that keeps growing: while there is a free room, the new one moves in, and when the house is full, everybody moves to a bigger one."
roots: bytes, distance
links: "slices: the three numbers that append works with; slice-traps: what happens when two slices share the free room; benchmarks: how to count allocations; queues: a list that must not grow for ever"
terms: "append = to add elements at the end of a slice, which may need a new array; allocation = asking for a new piece of memory while the program runs; preallocate = to make room for all elements before you add them"
docs: "Arrays, slices and strings: the mechanics of append | https://go.dev/blog/slices; Appending to and copying slices | https://go.dev/ref/spec#Appending_and_copying_slices"
---
```scene alt="On the left a small house with two full rooms. On the right a bigger house with four rooms, two of them free. Ravi carries a box over to it."
ground(204); path('M12 124L54 92L96 124V203H12Z',{fill:'w'}); cells(20,140,['1','2'],{cw:34,h:40,size:17}); text(54,78,'full',{size:15}); person(136,202,{who:'ravi',look:'r',walk:true,pose:'carry',mood:'happy',k:.9}); box(114,58,44,30,'3',{fill:'y',mono:true,size:17}); path('M184 124L246 84L308 124V203H184Z',{fill:'w'}); cells(192,140,['1','2',['3','y'],''],{cw:27,h:40,size:17}); text(246,72,'room to spare',{size:15})
```

::: why
Behind the last element of an array lies memory that belongs to somebody else. So an array cannot grow where it stands. A longer list needs a new, larger array, and every element has to be copied over. If you did that for each new element, adding a thousand of them would copy about half a million values. So we need a better plan: when you have to move, take a place that is larger than you need today.
:::

## Free room behind the window | spare room | cap minus len elements fit without moving

A [slice](@slices) has a length and a capacity. The capacity may be larger, and then there is free room behind the last element. `append` uses it:

```go run type
seats := make([]string, 0, 3)
seats = append(seats, "Asha")
seats = append(seats, "Ravi", "Om")
fmt.Println(seats, len(seats), cap(seats))
```

No array was made here except the first one. `append` wrote the names into the free places and gave back a slice with a larger length.

To add all elements of another slice, put three dots behind it:

```go run
a := []int{1, 2}
b := []int{3, 4, 5}
a = append(a, b...)
fmt.Println(a)
```

## Full? Then everybody moves | a new array | larger array, copy all, then add

::: watch Before and after the move
```go run
s := make([]int, 0, 2)
s = append(s, 1, 2)
old := s
s = append(s, 3)
s[0] = 99
fmt.Println(s, old)
```
@ 2 | s, len(s), cap(s) | The room is used up: length and capacity are both 2.
@ 4 | s, len(s), cap(s) | No room for the 3. `append` made a larger array, copied 1 and 2, and added 3.
@ 5 | s, old | `s` looks at the new array, `old` still at the old one. They have nothing in common any more.
:::

How much larger? Let us look. This program prints the capacity each time it changes:

```go run
var s []int
last := 0
for i := range 5000 {
	s = append(s, i)
	if cap(s) != last {
		last = cap(s)
		fmt.Print(last, " ")
	}
}
fmt.Println()
```

Small slices double. Larger ones grow by a smaller share, because half-empty large arrays waste memory. The exact numbers belong to this version of Go and may change. What stays is the idea: each move makes room for many more elements, so moves become rare. Over a long run, one `append` costs only a few copies on average.

## Keep what comes back | s = append(s, x) | the result is a new slice value

`append` cannot change your slice variable, because it got a copy of the three numbers. It returns three new ones. If you forget to take them, Go tells you:

```go error="is not used"
s := []int{1, 2}
append(s, 3)
fmt.Println(s)
```

For the same reason, your own function that adds something has to return the slice:

```go run hl=2
func addGuest(list []string, name string) []string {
	return append(list, name)
}

guests := []string{"Asha"}
guests = addGuest(guests, "Kabir")
fmt.Println(guests)
```

## Say how many are coming | preallocate | make([]T, 0, n) and nobody has to move

If you know the number, reserve the room at the start. `testing.AllocsPerRun` runs a function several times and says how often it asked for new memory:

```go run
func fill(s []int) []int {
	for i := range 1000 {
		s = append(s, i)
	}
	return s
}

list := []int{}
grow := func() { list = fill(nil) }
reserve := func() { list = fill(make([]int, 0, 1000)) }

fmt.Println("grow:   ", testing.AllocsPerRun(100, grow))
fmt.Println("reserve:", testing.AllocsPerRun(100, reserve))
fmt.Println(len(list))
```

Do this when the number is known anyway, for example the length of another list. If you have to guess, let `append` do its work. It is good at it.

::: trap Room, or elements?
```go run
names := []string{"Asha", "Om"}
lengths := make([]int, len(names))
for _, name := range names {
	lengths = append(lengths, len(name))
}
fmt.Println(lengths)
```

`make([]int, 2)` makes a slice that already **has** two elements, both 0. `append` adds behind them. You wanted `make([]int, 0, 2)`: no elements, room for two.
:::

::: predict What does the caller see?
```go run
func add(s []int) {
	s = append(s, 4)
}

s := []int{1, 2, 3}
add(s)
fmt.Println(s, len(s))
```
---
Three elements. `append` made a new slice value, but it stayed inside `add`. The caller still has its old three numbers: same pointer, same length.
:::

::: exercise Only the even ones
Write `evens(numbers []int) []int` that returns a new list with the even numbers. Which capacity would you reserve, and why?
---
```go run
func evens(numbers []int) []int {
	var result []int
	for _, n := range numbers {
		if n%2 == 0 {
			result = append(result, n)
		}
	}
	return result
}

fmt.Println(evens([]int{3, 4, 8, 9, 10}))
```

Nobody knows how many are even before looking, so starting with nothing is fine. `make([]int, 0, len(numbers))` is right too: it never moves, and it may waste some room.
:::

::: quiz Why does `append` return a slice?
- [x] Because the length changes, and perhaps the array too
- [ ] So that you can print the result
- [ ] Because slices cannot be changed
---
A slice value is pointer, length and capacity. After an append the length is new, and after a move the pointer and the capacity are new as well.
:::
