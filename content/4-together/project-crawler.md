---
title: "Project: a crawler that comes home"
key: Crawler
lead: You build a program that starts at one page, follows all links, visits every page once, does several at a time, and stops when it is told to. Everything from this branch is in it.
hook: "You walk through a strange building. A chalk mark on each door keeps you from going in circles."
roots: many, failure
links: "worker-pools: the limit; context: the stop signal; small-interfaces: the crawler asks for one ability and does not know the web; http-client: with it, this crawler can visit real pages; fakes: a small web in memory is a stand-in for the real one"
terms: "crawler = a program that follows links from page to page; graph = things and the connections between them, here pages and links; coordinator = the one goroutine that owns the data and gives out the work"
docs: "Pipelines and cancellation | https://go.dev/blog/pipelines; Package context | https://pkg.go.dev/context"
---
```scene alt="Ravi stands in a corridor with three doors. Two of them have a chalk mark. He is about to mark the third one."
ground(204); path('M8 48H312',{c:'dim'}); door(46,204,{w:54,h:118,fill:'s'}); door(122,204,{w:54,h:118,fill:'s'}); door(276,204,{w:56,h:118,fill:'w'}); tick(46,130,13); tick(122,130,13); person(206,202,{who:'ravi',look:'r',mood:'happy',hr:[246,112]}); line(246,112,253,105,{sw:5}); path('M72 72C92 58 100 58 116 72',{c:'dim'}); path('M150 72C180 48 240 48 268 72',{c:'dim'})
```

::: why
Pages link to each other in circles: home to news, news to home. A program that follows every link never ends. One that visits page after page spends its time waiting, because [distance takes time](@why-concurrency). And one that opens everything at once is a burden for the other side. So the task has three parts that pull against each other: be complete, be quick, be polite. And whatever happens, all goroutines must come home.
:::

## Ask for one ability | Fetcher | give me the links of a page

The crawler needs only one thing from the web. In a [small interface](@small-interfaces) we say what. For today, the web is a map in memory, and each page takes 20 ms.

```go plain file=site.go
package main

import (
	"context"
	"fmt"
	"time"
)

// Fetcher finds the links on a page.
type Fetcher interface {
	Links(ctx context.Context, page string) ([]string, error)
}

// Site is a small web in memory.
type Site map[string][]string

func (s Site) Links(ctx context.Context, page string) ([]string, error) {
	select {
	case <-time.After(20 * time.Millisecond):
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	links, ok := s[page]
	if !ok {
		return nil, fmt.Errorf("page %s: not found", page)
	}
	return links, nil
}

var site = Site{
	"/":      {"/go", "/map", "/about"},
	"/go":    {"/", "/go/1", "/go/2"},
	"/go/1":  {"/go", "/go/2"},
	"/go/2":  {"/go", "/old"},
	"/map":   {"/", "/map/1"},
	"/map/1": {"/map", "/old"},
	"/about": {"/"},
}
```

## One owner | one owner | only the loop touches the map

It is tempting to give a map with a [lock](@mutex) to all goroutines. There is a calmer way. **One** goroutine, the coordinator, owns the list of pages to do and the set of pages seen. The others only fetch, and send home what they found.

```go plain file=crawl.go hl=24,30,33,37,42
package main

import "context"

type Result struct {
	Page  string
	Links []string
	Err   error
}

// Crawl visits every page that can be reached from start, each one
// once, and at most limit at the same time.
func Crawl(ctx context.Context, f Fetcher, start string, limit int) ([]Result, error) {
	var all []Result
	seen := map[string]bool{start: true}
	todo := []string{start}
	running := 0
	home := make(chan Result)

	for {
		if ctx.Err() != nil {
			todo = nil // begin nothing new
		}
		for len(todo) > 0 && running < limit {
			page := todo[0]
			todo = todo[1:]
			running++
			go func() {
				links, err := f.Links(ctx, page)
				home <- Result{page, links, err}
			}()
		}
		if running == 0 {
			return all, ctx.Err()
		}

		r := <-home
		running--
		all = append(all, r)
		for _, link := range r.Links {
			if !seen[link] {
				seen[link] = true
				todo = append(todo, link)
			}
		}
	}
}
```

No lock, no [data race](@data-races): `seen`, `todo`, `running` and `all` are used by one goroutine only.

## When is it finished? | nobody out, none to do | running is 0 and todo is empty

An empty list is not the end, because a page that is still out may bring new links. The crawl is over when the list is empty **and** nobody is out. The number `running` says so. It also does two other jobs: it is the limit, and it makes sure that every goroutine is received once. So none can [leak](@goroutine-leaks).

```go run race vary type file=main.go with=site.go,crawl.go
package main

import (
	"context"
	"fmt"
	"time"
)

func main() {
	for _, limit := range []int{1, 4} {
		start := time.Now()
		all, err := Crawl(context.Background(), site, "/", limit)
		took := time.Since(start).Round(10 * time.Millisecond)
		fmt.Println("limit", limit, "pages", len(all), "in", took, err)
		for _, r := range all {
			if r.Err != nil {
				fmt.Println("  broken:", r.Err)
			}
		}
	}
}
```

Both find all pages. The race detector was on, and has nothing to say.

## Stop on request | cancel | begin nothing new, bring all home

If the context is cancelled, the loop empties `todo`, and the pages that are out come back early, because the fetcher listens too. You get what was found so far, and the reason:

```go run vary with=site.go,crawl.go
package main

import (
	"context"
	"fmt"
	"runtime"
	"time"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()

	all, err := Crawl(ctx, site, "/", 2)
	done := 0
	for _, r := range all {
		if r.Err == nil {
			done++
		}
	}
	fmt.Println("finished pages:", done)
	fmt.Println("reason to stop:", err)
	time.Sleep(10 * time.Millisecond)
	fmt.Println("goroutines left:", runtime.NumGoroutine()-1)
}
```

::: trap Workers that feed themselves
The first idea is often a [worker pool](@worker-pools) whose workers put new links into their own line:

```go panic="all goroutines are asleep - deadlock!" vary
jobs := make(chan int)
var wg sync.WaitGroup
for range 2 {
	wg.Go(func() {
		for n := range jobs {
			jobs <- n + 1 // two new links from this page
			jobs <- n + 2
		}
	})
}
jobs <- 1
wg.Wait()
```

As soon as all workers want to send, nobody is left to receive. A larger buffer only puts the moment off. Let the coordinator keep the list. It is a slice, and a slice can grow.
:::

::: predict Mark it later?
Suppose `seen[page] = true` is set only when the page comes **back**, and not when it is put on the list. What changes?
---
Pages are fetched more than once. `/go/2` is linked from `/go` and from `/go/1`. If it is on the list, or on its way, and not yet marked, the second link puts it there again. Mark the moment you decide, not the moment you are done. The same order protects a [payment](@idempotency) from being made twice.
:::

::: exercise Who links to the broken page?
Knowing that `/old` is missing is half the answer. Write a program that prints, for each broken page, the pages that link to it. `Crawl` stays as it is.
---
```go run with=site.go,crawl.go
package main

import (
	"context"
	"fmt"
	"slices"
)

func main() {
	all, err := Crawl(context.Background(), site, "/", 4)
	if err != nil {
		fmt.Println(err)
		return
	}
	from := map[string][]string{}
	for _, r := range all {
		for _, link := range r.Links {
			from[link] = append(from[link], r.Page)
		}
	}
	for _, r := range all {
		if r.Err != nil {
			slices.Sort(from[r.Page])
			fmt.Println(r.Page, "is linked from", from[r.Page])
		}
	}
}
```

The results come in any order, so the program sorts before it prints.
:::

::: quiz The list `todo` is empty. Is the crawl finished?
- [ ] Yes, there is nothing left to visit
- [x] Only if no page is still being fetched
- [ ] Only if the context has been cancelled
---
A page on its way may bring ten new links. "Nothing to do" and "nobody out" together mean the end. Many programs with goroutines hang or stop too early because they check only one of the two.
:::
