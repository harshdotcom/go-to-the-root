---
title: "Waiting: a counter for those still out"
key: WaitGroup
lead: A WaitGroup counts the goroutines that are still at work. Wait returns when the count is zero. Results go into separate places, so that nobody steps on another's foot.
hook: "The bus leaves when everyone who got off is back on. The driver counts."
roots: many, failure
links: "goroutines: main does not wait by itself; data-races: what goes wrong when two write to the same place; worker-pools: the same, with a limit; graceful-shutdown: a server waits for its last requests; errors: here the first of several is returned"
terms: "sync.WaitGroup = a counter of running goroutines that you can wait on; errgroup = a WaitGroup that also carries the first error home, from golang.org/x/sync; slot = one element of a slice that belongs to one goroutine"
docs: "WaitGroup, package sync | https://pkg.go.dev/sync#WaitGroup; Package errgroup | https://pkg.go.dev/golang.org/x/sync/errgroup"
---
```scene alt="A bus with an open door waits. The driver holds up a counter that says 1. One person is still running towards the bus, two are already inside."
ground(204); path('M14 62Q14 50 26 50H186Q200 50 200 64V182H14Z',{fill:'y'}); box(26,66,40,36,'',{fill:'w'}); box(74,66,40,36,'',{fill:'w'}); for (const x of [46,94]) {ring(x,88,11,11); dot(x-4,87,1.6); dot(x+4,87,1.6)} path('M124 66H156V182H124Z',{fill:'p'}); ring(52,184,17,17,{fill:'s'}); ring(170,184,17,17,{fill:'s'}); box(162,68,32,34,'1',{fill:'w',mono:true,size:19}); person(262,202,{who:'zoya',look:'l',run:true,mood:'worried'}); for (const y of [118,134,150]) line(292,y,308,y,{c:'dim'}); text(100,34,'not yet',{size:15})
```

::: why
A program that sleeps "long enough" is wrong twice: on a fast day it waits for nothing, and on a slow day it leaves too early. No fixed time is right, because nobody knows in advance how long a network or a disk needs. Only the goroutine itself knows when it is done. So it has to report back, and somebody has to count the reports.
:::

## Count out, count in | wg.Go, wg.Wait | plus one at the start, minus one at the end

```go run type vary
var wg sync.WaitGroup

for _, name := range []string{"Asha", "Ravi", "Zoya"} {
	wg.Go(func() {
		time.Sleep(rand.N(50 * time.Millisecond))
		fmt.Println(name, "is back")
	})
}

wg.Wait()
fmt.Println("the bus leaves")
```

`wg.Go(f)` counts up by one, starts `f` as a goroutine, and counts down when `f` returns. `wg.Wait()` stops here until the count is zero. The order of the names is different each time, and the last line is always last.

`wg.Go` is there since Go 1.25. In older code you see the same thing by hand: `wg.Add(1)` before `go`, and `defer wg.Done()` as the first line inside.

## A place for each result | own slot | goroutine i writes only results[i]

The goroutines need to bring something home. Make a slice that is long enough **before** they start. Each one gets its own index and writes there and nowhere else.

```go run hl=9,13
func price(shop string) int {
	time.Sleep(rand.N(30 * time.Millisecond))
	return len(shop) * 100
}

shops := []string{"corner", "market", "online shop"}

var wg sync.WaitGroup
prices := make([]int, len(shops))
for i, shop := range shops {
	wg.Go(func() {
		// this slot belongs to this goroutine alone
		prices[i] = price(shop)
	})
}
wg.Wait()
fmt.Println(prices)
```

The results are in the order of the shops, whoever was fastest. Different elements are different places in memory, so nobody disturbs anybody. Read the slice only after `Wait`. With `append` it would not work: all of them would change the same length.

## When one of them fails | errgroup | first error comes home, the rest can stop

A `WaitGroup` knows nothing of errors. `errgroup`, from the Go team but outside the standard library, does. Its functions return an error, and `Wait` returns the first one that was not nil.

```go run hl=7,18-19,28
package main

import (
	"errors"
	"fmt"

	"golang.org/x/sync/errgroup"
)

func load(page string) error {
	if page == "news" {
		return errors.New("no answer")
	}
	return nil
}

func main() {
	var g errgroup.Group
	g.SetLimit(2) // at most two at the same time
	for _, page := range []string{"home", "news", "shop"} {
		g.Go(func() error {
			if err := load(page); err != nil {
				return fmt.Errorf("load %s: %w", page, err)
			}
			return nil
		})
	}
	fmt.Println(g.Wait())
}
```

`Wait` waits for all, also after an error. With `errgroup.WithContext` the first error also tells the others that they can stop, and you will see how in [context](@context).

::: trap Counting too late
```go plain file=main.go
package main

import (
	"fmt"
	"sync"
)

func main() {
	var wg sync.WaitGroup
	for i := range 3 {
		go func() {
			wg.Add(1)
			defer wg.Done()
			fmt.Println(i)
		}()
	}
	wg.Wait()
}
```

```sh run with=main.go exit=1
$ go vet .
```

`Add` stands **inside** the goroutine. `main` can reach `Wait` before any of them has counted itself, sees zero, and leaves. The count must go up before the goroutine starts. `wg.Go` does it in the right order for you.
:::

::: predict Does Wait return?
```go run
var wg sync.WaitGroup
wg.Wait()
fmt.Println("nobody was out")
```
---
Yes, at once. The zero value of a WaitGroup is ready to use, and its count is 0. `Wait` does not wait for something to begin. It waits until nothing is running.
:::

::: exercise The fastest total
You have `func size(file string) int`, which takes a while. Write `total(files []string) int`, which asks for all sizes at once and returns their sum. Add up in one goroutine only.
---
```go run
func size(file string) int {
	time.Sleep(20 * time.Millisecond)
	return len(file)
}

func total(files []string) int {
	sizes := make([]int, len(files))
	var wg sync.WaitGroup
	for i, f := range files {
		wg.Go(func() { sizes[i] = size(f) })
	}
	wg.Wait()

	sum := 0
	for _, n := range sizes {
		sum += n
	}
	return sum
}

fmt.Println(total([]string{"a.txt", "notes.md", "go.mod"}))
```

It is tempting to write `sum += size(f)` in the goroutines. The next lesson shows why that loses numbers.
:::

::: quiz Why may ten goroutines write into the same slice here without a lock?
- [x] Because each one writes to an element of its own
- [ ] Because slices are safe to share in Go
- [ ] Because `Wait` puts the writes in order
---
A conflict needs one place that two of them use. Ten elements are ten places. As soon as two write to the same one, or somebody calls `append`, this no longer holds.
:::
