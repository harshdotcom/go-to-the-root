---
title: "Slices: a window on an array"
key: Slice
lead: A slice does not hold your values. It holds three small numbers that say where they are. Almost every surprise with slices becomes clear once you see those three.
hook: "A slice is a window frame: it shows part of the wall, but it is not the wall."
roots: bytes
links: "arrays: the wall behind the window; slice-traps: when two windows show the same wall; requests-responses: a request body arrives as a []byte, which is a slice; streams: a reader fills the slice you hand it"
terms: "slice = a pointer to an array, a length and a capacity; backing array = the array that a slice looks at; length = how many elements a slice shows; capacity = how many elements there are from its first one to the end of the backing array"
docs: "Slice types | https://go.dev/ref/spec#Slice_types; Go Slices: usage and internals | https://go.dev/blog/slices-intro"
---
```scene alt="Asha holds a window frame in front of a wall of five numbered bricks. Through the frame, three bricks can be seen."
ground(204); cells(14,96,['10','20','30','40','50'],{cw:41,h:40,size:15}); path('M51 86H182V146H51Z M55 90H178V142H55Z'); person(246,202,{who:'asha',look:'l',mood:'happy',hr:[206,158]}); line(182,146,206,158); text(116,74,'len 3',{size:15}); text(116,170,'the window',{size:14,c:'soft'}); text(14,34,'the wall: an array',{size:14,anchor:'start',c:'soft'})
```

::: why
An [array](@arrays) has a fixed size, and assigning it copies all of it. A list of a million orders should be cheap to hand to a function, and nobody knows in advance how long it will be. So Go adds a small value in front of the array: one that can be copied for almost nothing and can look at any part of it. That value is the slice.
:::

## Three numbers, not the data | three numbers | pointer, length, capacity

`[]int` reads "slice of int". No number stands between the brackets, because the length is not part of the type.

```go run type
wall := [6]int{10, 20, 30, 40, 50, 60}
window := wall[1:4]
fmt.Println(window)
fmt.Println(len(window), cap(window))
```

`wall[1:4]` starts at index 1 and stops **before** index 4. The slice that comes back holds:

- a **pointer** to `wall[1]`, the first element it shows,
- its **length**: 3 elements can be seen,
- its **capacity**: 5 elements lie between its first one and the end of the wall.

On a 64-bit machine that is 3 times 8 bytes, however long the array is:

```go run
small := []byte{1}
big := make([]byte, 1_000_000)
fmt.Println(unsafe.Sizeof(small), unsafe.Sizeof(big))
```

## Copying a slice copies the frame | copy the frame | same wall behind both

When you assign a slice or pass it to a function, only the three numbers are copied. Both slices still look at the same array.

::: watch Two frames, one wall
```go run
wall := [4]int{10, 20, 30, 40}
a := wall[0:3]
b := a
b[0] = 99
b = b[1:]
fmt.Println(a, b, wall)
```
@ 2 | a, len(a), cap(a) | `a` shows the first three bricks. A fourth is there, out of sight.
@ 3 | a, b | `b` is a copy of the frame, not of the bricks.
@ 4 | a, b, wall | Writing through `b` paints a brick on the wall. `a` shows it too.
@ 5 | b, len(b), cap(b), a | Moving the frame of `b` changes only `b`.
:::

This is why a function can change the elements of a slice you give it, but not how many you see.

## You rarely see the array | make and literals | the array is made for you

Most slices are not cut from an array that you named. Go makes the array behind the curtain:

```go run
names := []string{"Asha", "Ravi"}
seats := make([]int, 3)
room := make([]int, 0, 100)
fmt.Println(names, len(names), cap(names))
fmt.Println(seats, len(seats), cap(seats))
fmt.Println(room, len(room), cap(room))
```

`make([]int, 0, 100)` shows nothing yet, but has room for 100. That is useful when you know how many are coming, as you will see with [append](@append).

::: sim slice Move the window
Change where the window starts and ends. Watch the three numbers.
:::

::: trap Reading outside the window
The capacity is not something you may read. Beyond the length, Go stops the program, even though the array has a value there.

```go panic="index out of range"
wall := [4]int{10, 20, 30, 40}
window := wall[0:2]
fmt.Println(window[2])
```

You may slice again up to the capacity, `window[:4]`, and then you see them.
:::

::: predict What does the wall look like now?
```go run
func paint(s []int) {
	s[0] = 7
	s = s[1:]
	s[0] = 8
}

wall := []int{1, 2, 3}
paint(wall)
fmt.Println(wall, len(wall))
```
---
`paint` got a copy of the frame. Both writes went to the shared array, so they stay. `s = s[1:]` moved only the frame inside `paint`, so `wall` still shows three.
:::

::: exercise The middle of a list
Write `middle(s []int) []int`. It returns the slice without its first and last element, and an empty slice if there are fewer than three. It must not copy any element.
---
```go run
func middle(s []int) []int {
	if len(s) < 3 {
		return nil
	}
	return s[1 : len(s)-1]
}

fmt.Println(middle([]int{1, 2, 3, 4}))
fmt.Println(len(middle([]int{1, 2})))
```

A nil slice has length 0 and is a perfectly good empty slice.
:::

::: quiz You pass a slice of a million integers to a function. How much is copied?
- [ ] All of them, because Go passes copies
- [ ] Nothing, because slices are passed by reference
- [x] Three machine words: pointer, length and capacity
---
Go always passes a copy. Here the copy is of the slice value itself, 24 bytes on a 64-bit machine. The array stays where it is.
:::
