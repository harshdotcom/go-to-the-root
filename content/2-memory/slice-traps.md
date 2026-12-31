---
title: "Slice traps: two windows, one wall"
key: Shared wall
lead: Slices are cheap because they share. Sharing is also where their surprises come from. There are only three of them, and each has a short cure.
hook: "Two painters work through two windows on the same wall: the second one paints over the first one's brick, and neither of them did anything wrong."
roots: bytes, change
links: "slices: the window and the wall; append: when a slice moves to a new wall; data-races: the same trap with two painters at the same moment; streams: a reader uses its buffer again and again"
terms: "aliasing = two names that lead to the same memory; full slice expression = s[a:b:c], where c limits the capacity; clone = a copy with an array of its own"
docs: "Go slices: usage and internals, a possible gotcha | https://go.dev/blog/slices-intro; Package slices | https://pkg.go.dev/slices; Slice expressions, simple and full | https://go.dev/ref/spec#Slice_expressions"
---
```scene alt="Asha and Ravi both paint brick number 4 of the same wall, one from each side. Asha painted 7, Ravi paints 8 over it."
ground(204); cells(92,96,['1','2','3',['8','r']],{cw:34,h:44,size:18}); text(211,86,'7',{size:18,mono:true,c:'soft'}); line(201,85,221,75,{c:'r'}); person(44,202,{who:'asha',look:'r',pose:'point',mood:'oh',say:'I wrote 7!',sx:52}); person(276,202,{who:'ravi',look:'l',mood:'happy',hr:[234,126],say:'and I wrote 8',sx:254}); text(160,166,'one wall',{size:15,c:'soft'})
```

::: why
A slice is a pointer, a length and a capacity. Copying it is cheap **because** the elements are not copied. That is a bargain with a condition: everybody who holds a slice of the same array can change what the others see. As long as you know who shares with whom, all is well. The traps below are the three places where people lose sight of it.
:::

## Append can write next door | shared free room | append writes there if cap allows it

::: watch Who overwrote my 7?
```go run
wall := make([]int, 3, 6)
a := append(wall, 7)
b := append(wall, 8)
fmt.Println(a, b)
```
@ 1 | wall, len(wall), cap(wall) | Three elements, and room for three more.
@ 2 | a, len(a), cap(a) | There is room, so the 7 is written on the same wall, behind the third brick.
@ 3 | a, b | `wall` still has length 3. So the 8 goes to the same place, and `a` shows it too.
:::

Nothing here is a bug in Go. `append` did what it always does: if there is room, use it. With a full slice, both calls would have moved to new arrays, and nobody would have noticed. That is what makes this trap nasty: it depends on the capacity, which you do not see.

It also hits a part of a list that somebody else is still using:

```go run hl=2-3
queue := []string{"Asha", "Ravi", "Om", "Zoya"}
front := queue[:2]
front = append(front, "Meera")
fmt.Println(front)
fmt.Println(queue)
```

Om has lost a place in the queue.

## Close the window at the end | s[a:b:b] | no spare room, so append must move

A third number sets where the capacity ends. This is a **full slice expression**:

```go run type hl=2
queue := []string{"Asha", "Ravi", "Om", "Zoya"}
front := queue[:2:2]
fmt.Println(len(front), cap(front))

front = append(front, "Meera")
fmt.Println(front)
fmt.Println(queue)
```

`queue[:2:2]` has length 2 and capacity 2. There is no free room, so `append` has to make a new array, and the queue stays as it was. Use this when you hand a part of your slice to code that may append to it.

If the other side may also **change** elements, that is not enough. Then give them a copy: `slices.Clone(queue[:2])`.

## A small window keeps the whole wall | kept alive | clone the part, let the rest go

As long as one slice looks at an array, the whole array stays in memory, not only the part that can be seen. Here three bytes hold on to 100 MB:

```go run
func used() uint64 {
	runtime.GC()
	var m runtime.MemStats
	runtime.ReadMemStats(&m)
	return m.HeapAlloc / 1_000_000
}

file := make([]byte, 100_000_000)
head := file[:3]
file = nil
fmt.Println("with a window:", used(), "MB")

head = slices.Clone(head)
fmt.Println("with a clone: ", used(), "MB")
fmt.Println(len(head))
```

`used` cleans up first and then asks how much memory is still in use. After `slices.Clone`, the three bytes have a small array of their own, and nobody needs the large one. The same happens with strings: a short piece of a long text keeps the long text. There the cure is `strings.Clone`.

## Take one out | slices.Delete | the rest moves up, keep the result

```go run type
queue := []string{"Asha", "Ravi", "Om", "Zoya"}
queue = slices.Delete(queue, 1, 2)
fmt.Println(queue, len(queue))
```

`slices.Delete(s, i, j)` removes the elements from `i` up to, but not including, `j`. An array has no holes, so everything behind moves up by one place, **in the same array**. The places left over at the end are set to zero values.

::: trap An old window after a delete
```go run
queue := []string{"Asha", "Ravi", "Om", "Zoya"}
old := queue
queue = slices.Delete(queue, 0, 1)
fmt.Printf("%q\n", queue)
fmt.Printf("%q\n", old)
```

`old` still has length 4 and looks at the same array, where the names have moved and the last place is empty. (`%q` prints texts with their quotes, so that you can see an empty one.) After `Delete`, `append` or `Insert`, use only the slice that came back. If you need the old list, clone it **before**.
:::

::: idea The rule for sharing
Whoever keeps a slice, or changes it, should own its array. If you are not sure that you do, `slices.Clone` first.
:::

::: predict Same code, one difference
```go run
s := []int{1, 2, 3}
a := append(s, 7)
b := append(s, 8)
fmt.Println(a[3], b[3])
```
---
Here both numbers survive. A slice literal has no free room: length 3, capacity 3. So each `append` made its own new array. Compare this with the first example, where the capacity was 6.
:::

::: exercise A safe top three
Write `top3(scores []int) []int`, which returns the three largest numbers. `slices.Sort` sorts a slice in place, but the caller's list must stay as it is, and the result must not hold on to a long list.
---
```go run
func top3(scores []int) []int {
	sorted := slices.Clone(scores)
	slices.Sort(sorted)
	slices.Reverse(sorted)
	return slices.Clone(sorted[:min(3, len(sorted))])
}

scores := []int{40, 95, 10, 70, 88}
fmt.Println(top3(scores))
fmt.Println(scores)
```

The first clone protects the caller's order. The second lets the long sorted copy go. `min` is built into Go and takes the smaller number, so a list of two is no problem.
:::

::: quiz When can `append(part, x)` change an element of another slice?
- [ ] Always, because slices share
- [ ] Never, because append makes a new array
- [x] When `part` has free capacity in an array that the other slice also shows
---
With free capacity, append writes behind the last element of `part`, and that place may belong to a longer slice. `part[:len(part):len(part)]` or a clone prevents it.
:::
