---
title: "Iterators: one value at a time"
key: Iterator
lead: An iterator is a function that hands out values one after another, until there are no more or you say stop. A for loop can walk over it like over a slice.
hook: "The baker hands you one loaf at a time. When you say stop, no more are baked."
roots: bytes, change
links: "closures: yield is a function that you are given; generics: iter.Seq works for every type; maps: the keys of a map come as an iterator; streams: the same idea for bytes that do not fit into memory; pagination: a long list from a server is also handed out in pieces"
terms: "iterator = a function that hands values to another function, one at a time; yield = the usual name of that other function, which returns false when no more values are wanted; iter.Seq = the standard type of an iterator with one value per step; lazy = working out a value only when it is asked for"
docs: "Package iter | https://pkg.go.dev/iter; Range over function types | https://go.dev/blog/range-functions"
---
```scene alt="Mo, the baker, hands one loaf at a time to Asha. She holds up her other hand to say stop. An oven behind Mo is still warm."
ground(204); box(12,96,62,106,'',{fill:'s'}); box(22,112,42,30,'',{fill:'k'}); dot(24,158); dot(43,158); dot(62,158); const m=person(110,202,{who:'mo',look:'r',mood:'happy',pose:'give'}); path('M140 128C140 112 178 112 178 128C178 136 172 138 159 138S140 136 140 128Z',{fill:'y'}); path('M150 118L154 126M160 116L163 125'); const a=person(252,202,{who:'asha',look:'l',pose:'stop',mood:'happy',say:'Stop, two\nis enough'}); path('M284 176C284 166 312 166 312 176C312 182 308 183 298 183S284 182 284 176Z',{fill:'y'}); path('M280 200H314L310 186H286Z',{fill:'w'})
```

::: why
A list has to be complete before you can walk over it. That costs memory for all of it, and work for elements that nobody may look at: you wanted the first match, and a million lines were read. It is better if the one who knows the values hands them out one by one, and the one who uses them can say "enough". Both sides then stay small, and neither needs to know how the other works.
:::

## A function that hands out | yield | each call hands over one value

An iterator is a function that gets a function. By habit, that inner function is called `yield`.

```go run type
func countdown(yield func(int) bool) {
	for n := 3; n > 0; n-- {
		if !yield(n) {
			return
		}
	}
}

for n := range countdown {
	fmt.Println(n)
}
```

The body of the loop **becomes** `yield`. Each time `countdown` calls `yield(n)`, the body runs once with this `n`. Nothing is stored in between.

::: watch Who is working now?
```go run
func countdown(yield func(int) bool) {
	n := 3
	for n > 0 {
		more := yield(n)
		if !more {
			return
		}
		n--
	}
}

for x := range countdown {
	fmt.Println("got", x)
	if x == 2 {
		break
	}
}
```
@ 2 | n | The loop has started `countdown`. No value yet.
@ 13 | x | `yield(3)` runs the body of the loop.
@ 4 | n, more | Back in `countdown`: `more` is true, so go on.
@ 13 | x | The next value.
@ 4 | n, more | After `break`, `yield` returns false. Time to stop.
:::

## False means stop | false = stop | clean up and return

When the loop ends early, by `break` or `return`, `yield` returns `false`. Then the iterator must not call it again. It cleans up, if there is something to clean up, and returns. A [`defer`](@defer) does its work here as in every function.

::: trap Not listening
```go panic="range function continued iteration after function for loop body returned false"
func forever(yield func(int) bool) {
	for n := 1; ; n++ {
		yield(n)
	}
}

for n := range forever {
	if n == 3 {
		break
	}
}
```

Without this check, the body of a finished loop would run again. Always write `if !yield(n) { return }`.
:::

## The standard type | iter.Seq | chain small steps, nothing stored

The type `func(yield func(int) bool)` has a name: `iter.Seq[int]`. For two values per step, as in a map, there is `iter.Seq2[K, V]`. Usually you write a function that **returns** an iterator, so that it can have parameters.

```go run
func Lines(text string) iter.Seq[string] {
	return func(yield func(string) bool) {
		rest := text
		for rest != "" {
			var line string
			line, rest, _ = strings.Cut(rest, "\n")
			fmt.Println("  cut", line)
			if !yield(line) {
				return
			}
		}
	}
}

func Having(word string, in iter.Seq[string]) iter.Seq[string] {
	return func(yield func(string) bool) {
		for line := range in {
			if strings.Contains(line, word) && !yield(line) {
				return
			}
		}
	}
}

log := "ok start\nerror disk\nok go on\nerror net"
for line := range Having("error", Lines(log)) {
	fmt.Println("found:", line)
	break
}
```

Only two lines were cut. The rest of the text was never touched, because nobody asked for it. This is called **lazy**: work is done when a value is wanted.

## From a list and back | Collect, Sorted | iterator to slice, in one word

The packages `slices` and `maps` speak iterator:

```go run
stock := map[string]int{"rice": 4, "salt": 9, "oil": 2}

names := slices.Sorted(maps.Keys(stock))
fmt.Println(names)

most := slices.Max(slices.Collect(maps.Values(stock)))
fmt.Println(most)

for i, name := range slices.Backward(names) {
	fmt.Println(i, name, stock[name])
}
```

`maps.Keys` hands out the keys, in no fixed order. `slices.Sorted` takes them all and returns a sorted slice. `slices.Collect` takes them as they come. `strings.Lines` and `strings.SplitSeq` cut a text the same way.

::: deep Pulling instead of pushing
Sometimes you want to ask for the next value yourself, for example to walk over two iterators side by side. `iter.Pull` turns an iterator around:

```go run
next, stop := iter.Pull(slices.Values([]string{"a", "b"}))
defer stop()
fmt.Println(next())
fmt.Println(next())
fmt.Println(next())
```

`stop` tells the iterator to clean up if you do not walk to the end.
:::

::: predict How often does it say "work"?
```go run
func squares(yield func(int) bool) {
	for n := 1; n <= 100; n++ {
		fmt.Println("work", n)
		if !yield(n * n) {
			return
		}
	}
}

for s := range squares {
	if s > 5 {
		fmt.Println("first:", s)
		break
	}
}
```
---
Three times. The squares of 1, 2 and 3 were needed to find the first one above 5. With a slice, all 100 would have been worked out first.
:::

::: exercise Take the first n
Write `Take[T any](n int, in iter.Seq[T]) iter.Seq[T]`. It hands out at most `n` values, and it must not take one value too many from `in`.
---
```go run
func Take[T any](n int, in iter.Seq[T]) iter.Seq[T] {
	return func(yield func(T) bool) {
		if n <= 0 {
			return
		}
		left := n
		for x := range in {
			left--
			if !yield(x) || left == 0 {
				return
			}
		}
	}
}

numbers := func(yield func(int) bool) {
	for n := 1; yield(n); n++ {
	}
}
fmt.Println(slices.Collect(Take(4, numbers)))
```

`numbers` never ends by itself, and that is fine: it only works when asked. The copy `left := n` lets you walk over the same iterator twice.
:::

::: quiz What should an iterator do when `yield` returns false?
- [ ] Skip this value and go on with the next one
- [ ] Return the error to the loop
- [x] Clean up and return
---
False means that the loop has ended. A value handed out after that has nobody to take it, and Go stops the program with a panic.
:::
