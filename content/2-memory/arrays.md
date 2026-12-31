---
title: "Arrays: a fixed row of neighbours"
key: Array
lead: An array is a row of values of one type, side by side in memory, with a length that never changes. You will seldom use one directly, but slices, strings and files all stand on this idea.
hook: "An array is an egg box: it has a fixed number of places, they lie side by side, and you take the box as a whole."
roots: bytes, distance
links: "slices: a window on an array, and what you use every day; structs: neighbours too, but of different types; indexes: databases also read whole blocks of neighbours at once; latency: near and far, this time between machines"
terms: "array = a fixed number of values of one type, side by side; element = one value in an array; cache = a small, very quick memory close to the processor; cache line = the block of bytes that is fetched into the cache at once, often 64 bytes"
docs: "Array types | https://go.dev/ref/spec#Array_types; Arrays in Effective Go | https://go.dev/doc/effective_go#arrays; What every programmer should know about memory: CPU caches | https://lwn.net/Articles/252125/"
---
```scene alt="Asha holds a long egg box with six numbered places. Five hold an egg, one is empty. She says: always six places."
ground(204); path('M96 104H300V146H96Z',{fill:'s'}); for (let i=0;i<6;i++) { const x=113+i*34; ring(x,118,13,17,{fill:i<5?'w':'p',c:i<5?'':'dim'}); } path('M96 118H300V146H96Z',{fill:'y'}); for (let i=0;i<6;i++) text(113+i*34,138,String(i),{mono:true,size:15}); person(54,202,{who:'asha',look:'r',mood:'happy',hr:[94,130],say:'Always six places',sx:80}); text(198,170,'side by side',{size:14.5,c:'soft'})
```

::: why
Memory is a row of numbered bytes. The fastest way to find something there is not to search, but to **calculate**. If all values have the same size and lie side by side without gaps, then value number 5 starts at: start + 5 x size. One multiplication, one addition, and you are there, whether the row has ten values or ten million. This only works while nobody pushes anything in between, so the row keeps its length.
:::

## The length is part of the type | [6]int | the length belongs to the type and never changes

```go run type
var eggs [6]int
eggs[0] = 1
eggs[5] = 1
fmt.Println(eggs, len(eggs))

days := [...]string{"Mon", "Tue", "Wed"}
fmt.Printf("%T\n", days)
```

`[6]int` is an array of six `int`. The first place has index 0, the last has index 5. Places that you do not fill hold the [zero value](@zero-values). With `[...]` the compiler counts for you.

`[3]string` and `[4]string` are two different types, as different as a number and a text:

```go error="cannot use days"
var week [7]string
days := [3]string{"Mon", "Tue", "Wed"}
week = days
fmt.Println(week)
```

And there is no place outside the box. Go checks every index:

```go error="out of bounds"
eggs := [6]int{}
fmt.Println(eggs[6])
```

If the index is known only while the program runs, the check happens then, and the program stops with a panic. In some older languages it would read whatever lies next to the array, and many security holes began that way.

## A copy copies everything | the whole box | b := a copies all elements

::: watch Two boxes
```go run
a := [3]int{1, 2, 3}
b := a
b[0] = 9
p := &a
p[2] = 7
fmt.Println(a, b, a == b)
```
@ 2 | a, b | All three values were copied.
@ 3 | a, b | Only the second box changed.
@ 5 | a, b | A pointer leads to the first box, so this changes `a`.
:::

An array is a plain value, like a number or a struct. Handing over a million elements copies a million elements. That is honest, but often not what you want, and it is one reason why [slices](@slices) exist.

## Neighbours in memory | start + i x size | one calculation finds any element

```go run vary
prices := [4]int64{40, 60, 25, 90}
for i := range prices {
	fmt.Println(i, &prices[i], prices[i])
}
```

Look at the last digits of the addresses, which are hexadecimal: 8 bytes from one to the next, because an `int64` has 8 bytes. That is the whole secret of an array. Finding `prices[3]` is exactly as much work as finding `prices[0]`.

## The machine loves neighbours | cache line | memory comes in blocks of neighbours

Memory is far away for a processor, so it keeps copies of what was used last in a small, quick memory, the **cache**. And it never fetches a single byte. It fetches a whole block of neighbours, a **cache line**, often 64 bytes. So the next few elements are already there when you ask for them.

You can measure it. This program adds up the same 16 million numbers twice: row by row, and then column by column.

```go run vary
type Grid [4000][4000]int32

func byRows(grid *Grid) int32 {
	var sum int32
	for y := range 4000 {
		for x := range 4000 {
			sum += grid[y][x]
		}
	}
	return sum
}

func byColumns(grid *Grid) int32 {
	var sum int32
	for x := range 4000 {
		for y := range 4000 {
			sum += grid[y][x]
		}
	}
	return sum
}

grid := new(Grid)
for y := range grid {
	for x := range grid[y] {
		grid[y][x] = 1
	}
}

start := time.Now()
a := byRows(grid)
rows := time.Since(start)
start = time.Now()
b := byColumns(grid)
columns := time.Since(start)
fmt.Println("the same sum:", a == b)
fmt.Println("row by row:", rows, " column by column:", columns)
```

```scene w=640 h=180 alt="A grid read in two ways. Row by row, the path stays inside one block of neighbours. Column by column, each step lands in another block." cap="Each row lies side by side in memory. Going along it uses every byte that was fetched. Going down needs a new block for each step."
for (const [x0,down] of [[50,false],[390,true]]) { for (let y=0;y<4;y++) cells(x0,38+y*30,Array.from({length:6},(_,i)=>['', (down?i===0:y===0)?'y':'w']),{cw:33,h:30}); } arrow([60,53],[236,53]); arrow([406,46],[406,148]); text(149,24,'along the row',{size:16}); text(489,24,'down the column',{size:16}); text(149,176,'one fetch, many numbers',{size:14.5,c:'g'}); text(489,176,'one fetch, one number',{size:14.5,c:'r'})
```

Same work, same result, only the order differs. Keep this in mind for later: reading neighbours is cheap, and jumping around is dear. It is true in memory, and even more so on a disk.

::: trap An array in a function call
```go run
func fill(eggs [6]int) {
	for i := range eggs {
		eggs[i] = 1
	}
}

var box [6]int
fill(box)
fmt.Println(box)
```

`fill` worked on its own copy of the whole box. Return the array, or take a slice.
:::

::: predict How many bytes?
```go run
var a [1000]int32
var b [1000]bool
fmt.Println(unsafe.Sizeof(a), unsafe.Sizeof(b))
```
---
An `int32` has 4 bytes and a `bool` has 1. An array adds nothing of its own: no length, no header. The length is known to the compiler, because it is part of the type.
:::

::: exercise Count the days
You get the days of ten visits as numbers from 0 (Monday) to 6 (Sunday): `[]int{0, 5, 6, 5, 2, 6, 5, 0, 5, 6}`. Count how many visits fell on each day. An array fits well here: there will always be seven days.
---
```go run
visits := []int{0, 5, 6, 5, 2, 6, 5, 0, 5, 6}
var perDay [7]int
for _, day := range visits {
	perDay[day]++
}
fmt.Println(perDay)
```

The day itself is the index. Nothing is searched. Remember this trick: the [map](@maps) will do the same with names in the place of numbers.
:::

::: quiz Why is `a[900000]` as quick to find as `a[0]`?
- [ ] Because arrays are kept in the cache
- [ ] Because Go sorts the elements first
- [x] Because the address is calculated: start plus index times size
---
Finding the place takes one calculation, however large the index is. (If that place is not in the cache, fetching the value takes longer. That is a different question.)
:::
