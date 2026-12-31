---
title: "Project: a stock keeper"
key: Inventory
lead: Build the memory of a small shop. Goods come in, goods go out, and at the end there is a clean list. You will use structs, maps, slices and pointers together, and choose each of them for a reason.
hook: "An inventory is a notebook with one line per thing: goods come in, goods go out, and no line may ever go below zero."
roots: truth, change
links: "methods: these functions will become methods of Stock; mutex: two sales at the same moment; project-bookings: the same rule, kept by a database; errors: better messages for the person at the counter"
terms: "invariant = something that must be true at all times, such as: no count is below zero; report = a sorted copy of the data, made for people"
docs: "Package slices | https://pkg.go.dev/slices; Package maps | https://pkg.go.dev/maps"
---
```scene alt="Tara stands beside a shelf with tea, coffee and juice, and holds a notebook. Om wants to take five juices, but only two are left."
ground(204); line(108,203,108,56); line(222,203,222,56); for (const y of [92,136,180]) line(108,y,222,y); for (const [y,n,t] of [[92,4,'tea'],[136,3,'coffee'],[180,2,'juice']]) { for (let i=0;i<n;i++) box(114+i*17,y-24,14,24,'',{fill:t==='juice'?'r':'y',r:2}); text(217,y-6,t,{size:14,anchor:'end',free:true}); } const p=person(270,202,{who:'tara',look:'l',mood:'calm',pose:'hold',say:'Only 2 left',sx:262}); paper(226,116,26,34,3,{fill:'w'}); person(50,202,{who:'om',look:'r',pose:'point',mood:'oh',say:'5 juices!',sx:52,sy:54})
```

::: why
Data has rules. A count of minus three juices makes no sense, and neither does a product that is listed twice. If each part of a program may write into the data as it likes, one of them will break a rule sooner or later, and you will notice it much later and somewhere else. So let the data have **one door**: a few functions that change it, and that check the rule each time. A rule that must always hold is called an **invariant**.
:::

## Step 1: choose the shape | map and struct | the key finds the line, the struct holds it

What questions will be asked? "How many teas do we have?" is asked all the time, by name. So a [map](@maps) from name to item is the right choice. One item has a count and a price, which belong together, so it is a [struct](@structs).

```go run type
type Item struct {
	Count int
	Price int // in cents
}

type Stock struct {
	Items map[string]*Item
}

s := &Stock{Items: map[string]*Item{}}
s.Items["tea"] = &Item{Count: 10, Price: 250}
s.Items["tea"].Count--
fmt.Println(s.Items["tea"].Count)
```

The map holds **pointers** to items. With `map[string]Item` you would have to take each item out, change it and put it back. Both ways are fine. This one makes the next step shorter.

## Step 2: one door for changes | one door | check the rule first, then change

```go run type hl=21-26
type Item struct {
	Count, Price int
}

type Stock struct {
	Items map[string]*Item
}

func receive(s *Stock, name string, count, price int) {
	item, ok := s.Items[name]
	if !ok {
		item = &Item{}
		s.Items[name] = item
	}
	item.Count += count
	item.Price = price
}

func sell(s *Stock, name string, count int) error {
	item, ok := s.Items[name]
	if !ok {
		return errors.New("we do not sell " + name)
	}
	if count > item.Count {
		return fmt.Errorf("only %d %s left", item.Count, name)
	}
	item.Count -= count
	return nil
}

s := &Stock{Items: map[string]*Item{}}
receive(s, "juice", 2, 400)
fmt.Println(sell(s, "juice", 5))
fmt.Println(sell(s, "bread", 1))
fmt.Println(sell(s, "juice", 2), s.Items["juice"].Count)
```

`fmt.Errorf` makes an error from a text with holes, like `Printf`. Look at the order inside `sell`: all questions come first, and the change comes last. If something is wrong, **nothing** has been changed yet. This order will come back when you work with [databases](@transactions).

One gap is left: both functions trust that `count` is greater than 0. `receive` with -20 could push a line below zero. In a real shop, `if count <= 0` is one more question at the top of both.

::: watch A refused sale changes nothing
```go run
stock := map[string]int{"juice": 2}
sell := func(name string, n int) bool {
	if n > stock[name] {
		return false
	}
	stock[name] -= n
	return true
}
first := sell("juice", 5)
second := sell("juice", 2)
fmt.Println(first, second, stock)
```
@ 1 | stock | Two juices on the shelf.
@ 9 | first, stock | Five were asked for. The answer is no, and the shelf is as it was.
@ 10 | second, stock | Two are possible. Now the shelf is empty, and never below zero.
:::

## Step 3: a list for people | sort a copy | a map has no order, so make a slice

People want to read a list from A to Z, or the most valuable goods first. A map has no order, so we copy what we need into a slice and sort that.

```go run type file=main.go
package main

import (
	"cmp"
	"errors"
	"fmt"
	"slices"
)

type Item struct {
	Count, Price int
}

type Stock struct {
	Items map[string]*Item
}

type Line struct {
	Name         string
	Count, Value int
}

func receive(s *Stock, name string, count, price int) {
	item, ok := s.Items[name]
	if !ok {
		item = &Item{}
		s.Items[name] = item
	}
	item.Count += count
	item.Price = price
}

func sell(s *Stock, name string, count int) error {
	item, ok := s.Items[name]
	if !ok {
		return errors.New("we do not sell " + name)
	}
	if count > item.Count {
		return fmt.Errorf("only %d %s left", item.Count, name)
	}
	item.Count -= count
	return nil
}

func report(s *Stock) []Line {
	lines := make([]Line, 0, len(s.Items))
	for name, item := range s.Items {
		value := item.Count * item.Price
		lines = append(lines, Line{name, item.Count, value})
	}
	slices.SortFunc(lines, func(a, b Line) int {
		return cmp.Or(
			cmp.Compare(b.Value, a.Value),
			cmp.Compare(a.Name, b.Name),
		)
	})
	return lines
}

func main() {
	s := &Stock{Items: map[string]*Item{}}
	receive(s, "tea", 10, 250)
	receive(s, "coffee", 4, 600)
	receive(s, "juice", 6, 400)
	if err := sell(s, "tea", 12); err != nil {
		fmt.Println("sorry:", err)
	}
	if err := sell(s, "tea", 2); err != nil {
		fmt.Println("sorry:", err)
	}

	total := 0
	for _, l := range report(s) {
		total += l.Value
		fmt.Printf("%-8s %3d  %7.2f\n", l.Name, l.Count, float64(l.Value)/100)
	}
	fmt.Printf("%-8s %3s  %7.2f\n", "total", "", float64(total)/100)
}
```

Four things to notice:

- `make([]Line, 0, len(s.Items))` reserves the room, because the number of lines is known.
- `cmp.Compare(b.Value, a.Value)` has `b` first, so the largest value comes first. `cmp.Or` takes the first answer that is not 0. If two values are equal, the name decides, and the list looks the same each time.
- `%-8s` prints a text 8 places wide, starting on the left. `%7.2f` prints a number 7 places wide with 2 digits after the point.
- Money is counted in cents. It becomes a decimal number only for the eyes of the reader.

::: trap Giving away the notebook
`report` returns copies. It would be shorter to hand out the map itself, but look what happens then:

```go run
type Item struct{ Count int }

items := map[string]*Item{"tea": {Count: 8}}
visitor := items
visitor["tea"].Count = -50
fmt.Println(items["tea"].Count)
```

Now there is a second door, and nobody checks the rule there. Give out copies, and let changes come in through your functions.
:::

::: predict Does the order matter?
Someone writes `sell` like this: first `item.Count -= count`, and then `if item.Count < 0 { return errors.New("not enough") }`. It returns the right error. What is wrong?
---
The count has already been changed, and it stays negative after the error. The next person sees a broken stock. Check first, then change. Or undo the change before you return, but that is one more thing that can be forgotten.
:::

::: exercise What must be ordered?
Write `low(s *Stock, limit int) []string`, which returns the names of all items with fewer than `limit` pieces, from A to Z.
---
```go run
type Item struct{ Count int }

type Stock struct{ Items map[string]*Item }

func low(s *Stock, limit int) []string {
	var names []string
	for name, item := range s.Items {
		if item.Count < limit {
			names = append(names, name)
		}
	}
	slices.Sort(names)
	return names
}

s := &Stock{Items: map[string]*Item{
	"tea": {Count: 8}, "juice": {Count: 1}, "coffee": {Count: 2},
}}
fmt.Println(low(s, 5))
```

The number of results is not known before, so `names` starts as a nil slice and `append` lets it grow.
:::

::: note What is still missing
When this program ends, the notebook is gone: it was only in memory. That is the question with which [the eighth branch](@why-databases) begins. And when two people sell at the same moment, the check and the change must not be torn apart. That is a question for [the fourth](@mutex).
:::

::: quiz Why does `sell` check everything before it changes anything?
- [x] So that a refused sale leaves the stock exactly as it was
- [ ] Because checking is quicker than changing
- [ ] Because Go does not allow a return after a change
---
An error should mean "it did not happen". If half of it happened, the caller cannot know what is true now.
:::
