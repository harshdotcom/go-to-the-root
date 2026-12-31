---
title: "Caching: keep the answer near"
key: Cache
lead: Most people ask for the same few things. Keep those answers close, and the long trip happens only once. The number that decides everything is how often you find what you look for.
hook: "The spices you use every day stand next to the stove, and the rest is down in the cellar."
roots: distance, bytes
links: "latency: the trip you save; maps: a small cache is a map with a rule for throwing things out; stale-caches: the price you pay; garbage-collector: a cache that never forgets is a memory leak"
terms: "cache = a near copy of an answer that is slow to get; hit = the answer was in the cache; miss = it was not, so you had to go to the source; hit rate = the part of all questions that are hits; eviction = throwing something out to make room; LRU = least recently used, throw out what nobody asked for longest"
docs: "HTTP Caching, RFC 9111 | https://www.rfc-editor.org/rfc/rfc9111.html; container/list | https://pkg.go.dev/container/list"
---
```scene alt="Kabir stands at the stove. A small shelf with three jars hangs next to the stove. A ladder goes down to a large cellar full of jars."
line(10,150,196,150,{c:'dim'}); line(246,150,310,150,{c:'dim'}); const p=person(150,148,{who:'kabir',look:'l',mood:'happy',hr:[110,84]}); box(18,112,58,38,'stove',{fill:'s',size:13}); box(40,92,68,6,'',{fill:'w',r:2}); box(44,72,16,20,'',{fill:'y'}); box(64,72,16,20,'',{fill:'r'}); box(84,72,16,20,'',{fill:'g'}); text(74,60,'every day',{size:14}); line(208,126,208,214); line(232,126,232,214); for(let y=136;y<212;y+=14) line(208,y,232,y,{sw:1.8}); for(let i=0;i<10;i++) box(20+i*17,190,13,18,'',{fill:i%3?'w':'s',r:2}); line(12,209,196,209); text(104,178,'the cellar: everything',{size:14,c:'soft'}); text(272,184,'far',{size:14,c:'soft'})
```

::: why
[Distance takes time](@latency), and some answers take work: a query over a million rows, a picture made smaller, a call to another company. The work is the same each time, and the answer is often the same too. People do not ask evenly either. A few products, a few articles, a few users get most of the questions. So a small store close to you can answer most of them, although it holds only a small part of everything.
:::

## Look near first | cache-aside | cache, then source, then remember

The program asks the cache. On a miss it goes to the source and puts a copy into the cache for the next one. This pattern is called **cache-aside**.

```go run type hl=8-10
type Prices struct {
	near         map[string]int
	load         func(name string) int // the slow source
	hits, misses int
}

func (p *Prices) Get(name string) int {
	if v, ok := p.near[name]; ok {
		p.hits++
		return v
	}
	p.misses++
	v := p.load(name)
	p.near[name] = v
	return v
}

slow := func(name string) int {
	time.Sleep(50 * time.Millisecond) // a trip to the database
	return len(name) * 10
}
p := &Prices{near: map[string]int{}, load: slow}
start := time.Now()
for range 1000 {
	p.Get("tea")
	p.Get("milk")
}
fmt.Println("hits", p.hits, "misses", p.misses)
fmt.Println("faster than 1 s:", time.Since(start) < time.Second)
```

Without the map, 2000 trips of 50 ms take 100 seconds. This version is for one goroutine; the exercise below makes it safe for many.

## The hit rate decides | the hit rate | count the misses, not the hits

Say that a hit takes 1 ms and a miss takes 50. The average follows from the share of each:

```go run
for _, hit := range []float64{0, 0.5, 0.9, 0.99} {
	avg := hit*1 + (1-hit)*50
	fmt.Printf("%3.0f%% hits: %5.2f ms, database gets %4.0f of 1000\n",
		hit*100, avg, (1-hit)*1000)
}
```

Look at the last column. From 90 to 99 percent sounds like a small step, but the database gets **ten times** less work. The source feels only the misses.

::: sim cache What does the hit rate buy?
Change the hit rate and the price of a miss. Watch the average, and watch what the database still has to do.
:::

## Make room | evict | throw out what was unused longest

Memory is small, so a cache needs a limit and a rule for what goes. A good guess is that what was used a moment ago will be used again soon. So throw out the one that nobody asked for longest: **least recently used**, or LRU.

It needs two things. A map finds an entry at once. A list keeps the order of use: touch an entry and it moves to the front, and the one at the back leaves.

```go run hl=28,38-39
package main

import (
	"container/list"
	"fmt"
	"math/rand/v2"
)

type LRU struct {
	max   int
	order *list.List // front: used last, back: unused longest
	at    map[int]*list.Element
}

type entry struct{ key, value int }

func New(max int) *LRU {
	return &LRU{max: max, order: list.New(), at: map[int]*list.Element{}}
}

func (c *LRU) Get(key int) (int, bool) {
	e, ok := c.at[key]
	if !ok {
		return 0, false
	}
	c.order.MoveToFront(e)
	return e.Value.(entry).value, true
}

func (c *LRU) Put(key, value int) {
	if e, ok := c.at[key]; ok {
		e.Value = entry{key, value}
		c.order.MoveToFront(e)
		return
	}
	c.at[key] = c.order.PushFront(entry{key, value})
	if c.order.Len() > c.max {
		old := c.order.Remove(c.order.Back()).(entry)
		delete(c.at, old.key)
	}
}

func main() {
	// 100,000 products; a few of them are asked for very often
	r := rand.New(rand.NewPCG(1, 2))
	popular := rand.NewZipf(r, 1.1, 1, 99_999)
	for _, max := range []int{100, 1000, 10_000} {
		c, hits := New(max), 0
		for range 300_000 {
			key := int(popular.Uint64())
			if _, ok := c.Get(key); ok {
				hits++
				continue
			}
			c.Put(key, key*2)
		}
		fmt.Printf("room for %5d: %2d%% hits\n", max, hits*100/300_000)
	}
}
```

The smallest cache holds 1 product in 1000 and still answers a large part of the questions. This is because the questions in this example are very uneven. If everything is asked for equally often, a cache that holds 1 in 1000 helps 1 time in 1000. Measure your own traffic.

## The nearest cache is not yours | Cache-Control | let the browser keep the answer

The best trip is the one that nobody makes. With one header, you allow the browser to keep an answer, and everything between you and it.

```http
HTTP/1.1 200 OK
Cache-Control: public, max-age=3600
Content-Type: image/png
```

- `max-age=3600`: the answer is fresh for 3600 seconds and may be used again without asking.
- `public`: shared caches on the way may keep it too.
- `private`: only the browser of this one person may keep it. Use it for pages with personal data.
- `no-store`: nobody may keep it.

You cannot call such a copy back. For a file that may change, put the version into its name, like `app.4f2a.css`. A new version gets a new name, and nobody has an old copy of that.

::: trap The key that forgets the person
A basket page is slow, so someone caches it under its path. The path is the same for everybody.

```go run
cache := map[string]string{}
page := func(user, path string) string {
	key := path // wrong: the answer depends on the user too
	if v, ok := cache[key]; ok {
		return v
	}
	cache[key] = "basket of " + user
	return cache[key]
}

fmt.Println("asha sees:", page("asha", "/basket"))
fmt.Println("ravi sees:", page("ravi", "/basket"))
```

Ravi reads the basket of Asha. Everything that changes the answer has to be part of the key: the user, the language, the filter.
:::

::: predict One percent
Your hit rate falls from 99 percent to 98 percent. Visitors notice nothing. What does the database notice?
---
Twice the work. The misses went from 1 in 100 to 2 in 100. This is also why an empty cache after a restart is dangerous: for a while the database gets **everything**, which may be a hundred times what it is used to.
:::

::: exercise Give each entry an end
Write a cache that is safe for many goroutines and forgets an entry after a fixed time. `Get(key string, now time.Time)` takes the time from outside, so that a test needs no waiting.
---
```go run
type item struct {
	value string
	until time.Time
}

type Cache struct {
	mu    sync.Mutex
	keep  time.Duration
	items map[string]item
}

func (c *Cache) Put(key, value string, now time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items[key] = item{value, now.Add(c.keep)}
}

func (c *Cache) Get(key string, now time.Time) (string, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	it, ok := c.items[key]
	if !ok || !now.Before(it.until) {
		delete(c.items, key)
		return "", false
	}
	return it.value, true
}

c := &Cache{keep: time.Minute, items: map[string]item{}}
noon := time.Date(2027, 1, 4, 12, 0, 0, 0, time.UTC)
c.Put("tea", "3.50", noon)
fmt.Println(c.Get("tea", noon.Add(59*time.Second)))
fmt.Println(c.Get("tea", noon.Add(60*time.Second)))
```

An entry that nobody asks for again is never deleted here. A real cache also has a limit on its size, like the LRU above.
:::

::: quiz The hit rate rises from 80 to 90 percent. What happens to the load on the database?
- [ ] It falls by 10 percent
- [x] It falls to one half
- [ ] It stays the same, because hits do not touch the database
---
The database sees only misses. They went from 20 in 100 to 10 in 100, which is half.
:::
