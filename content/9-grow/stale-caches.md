---
title: "Stale caches: when the copy is old"
key: Stale
lead: A cache is a second copy of the truth, and a copy does not know that the original has changed. You choose how old it may be, how it is told, and who fetches the new one.
hook: "The note on the fridge still says that there is milk. The fridge is the truth, and the note is a cache."
roots: truth, many
links: "caching: why you want the copy at all; data-races: the same kind of race, now between a database and a cache; waiting: many goroutines wait for one result; replication: a database replica is an old copy too"
terms: "stale = a copy that is older than the original; TTL = time to live, how long a copy may be used; stampede = many requests miss at the same moment and all go to the source; single flight = one goroutine fetches, the others wait for its result"
docs: "Scaling Memcache at Facebook | https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf; Package singleflight | https://pkg.go.dev/golang.org/x/sync/singleflight"
---
```scene alt="Meera reads a note on a closed fridge that says milk: 1. Next to it, the open fridge is empty."
ground(204); box(118,58,72,146,'',{fill:'w',r:7}); line(118,104,190,104); line(128,74,128,92,{sw:3}); line(128,116,128,146,{sw:3}); paper(137,108,48,50,'milk\nyes',{size:12.5}); person(56,202,{who:'meera',look:'r',mood:'happy',hr:[100,130]}); box(224,58,72,146,'',{fill:'b',r:7}); line(230,104,290,104,{c:'soft'}); line(230,150,290,150,{c:'soft'}); path('M296 58L314 50V212L296 204Z',{fill:'w'}); text(260,132,'empty',{size:15}); text(154,46,'the note',{size:14}); text(258,46,'the truth',{size:14})
```

::: why
One place has to be right, and that is the database. A [cache](@caching) is a second place with the same fact. Two places cannot change at the same instant, because a message between them needs time and can get lost. So there is always a moment in which the copy is old. You cannot remove this moment. You can make it short, you can give it an upper limit, and you can choose which facts may be a little old at all.
:::

## How old may it be? | TTL | the longest time a copy may be wrong

Give each copy an end: a **time to live**. After it, the copy is not used any more, whatever happened.

- A list of the most read articles: an hour is fine.
- The number of cups in stock on a shop page: some seconds are fine, because the order checks again.
- The number of cups when you **sell** one: no cache. Ask the database, inside the [transaction](@transactions).

The TTL is the longest lie you accept. It is also your safety net: whatever goes wrong with the other methods, the error ends by itself.

## Tell the copy | write, then delete | change the truth, then drop the copy

If your own program makes the change, it can throw the copy away. The next reader misses, asks the database, and gets the new value.

```go run type hl=6-7
db := map[string]int{"tea": 350}
cache := map[string]int{"tea": 350}

setPrice := func(name string, price int) {
	db[name] = price    // 1. the truth
	delete(cache, name) // 2. the copy
}
getPrice := func(name string) int {
	if v, ok := cache[name]; ok {
		return v
	}
	cache[name] = db[name]
	return cache[name]
}

fmt.Println(getPrice("tea"))
setPrice("tea", 400)
fmt.Println(getPrice("tea"))
```

Why delete, and not write the new price into the cache? Two writers could reach the database in one order and the cache in the other, and then the wrong price stays. A delete has no order: twice deleted is still deleted. The engineers of Facebook gave the same reason in their paper on memcache: a delete is idempotent.

## The slow reader | the late reader | puts back an old value after the delete

Delete after write still leaves a small hole. A reader takes the old price from the database, and is slow. Meanwhile the price changes and the copy is deleted. Then the reader goes on, and puts its **old** price into the cache.

::: watch Reader and writer cross
```go run
db, cache := 350, 0
seen := db   // reader: a miss, so it reads the database
db = 400     // writer: a new price
cache = 0    // writer: deletes the copy
cache = seen // reader: goes on, and stores what it saw
fmt.Println("database", db, "cache", cache)
```
@ 2 | seen, db, cache | The reader has 350 in its hand. It has not stored it yet.
@ 3 | seen, db, cache | The writer changes the truth.
@ 4 | seen, db, cache | It deletes the copy, but there was none.
@ 5 | seen, db, cache | The reader stores the old price, after the delete. Nothing will remove it now.
:::

It is rare, because the reader must be slower than the whole write. With enough traffic, rare things happen each day. Two things help:

- Every entry has a TTL, so the wrong price does not live for ever.
- The copy carries a **version** from the database, and the cache refuses one that is older than what it knows. The exercise builds this.

## One goes, all wait | single flight | first one fetches, the others wait

The most popular entry ends at noon. At 12:00:00 a thousand requests miss at the same moment, and all of them send the same slow query. This is a **stampede**. The cure: the first one goes, the others wait for its answer.

```go run hl=13-17,23
type call struct {
	done  chan struct{} // closed when value is ready
	value int
}

type Flight struct {
	mu    sync.Mutex
	calls map[string]*call
}

func (f *Flight) Do(key string, load func() int) int {
	f.mu.Lock()
	if c, ok := f.calls[key]; ok { // somebody is already on the way
		f.mu.Unlock()
		<-c.done
		return c.value
	}
	c := &call{done: make(chan struct{})}
	f.calls[key] = c
	f.mu.Unlock()

	c.value = load() // the slow trip, without the lock
	close(c.done)    // wake up all who wait

	f.mu.Lock()
	delete(f.calls, key)
	f.mu.Unlock()
	return c.value
}

var trips atomic.Int64
load := func() int {
	trips.Add(1)
	time.Sleep(100 * time.Millisecond)
	return 350
}
flight := &Flight{calls: map[string]*call{}}
var wg sync.WaitGroup
for range 1000 {
	wg.Go(func() { flight.Do("tea", load) })
}
wg.Wait()
fmt.Println("1000 requests,", trips.Load(), "trip to the database")
```

In a real program use `golang.org/x/sync/singleflight`. It has the same `Do`, and it also handles errors and a `load` that panics. Ours would leave everybody waiting.

::: trap Delete first, then write
The other order looks harmless. But between the delete and the write there is a wide gap, as long as the whole database write. A reader who comes then loads the old value, and the write that follows does not delete it again.

```go run
db, cache := 350, 350

cache = 0 // writer: delete first
if cache == 0 {
	cache = db // reader: comes in between, and loads the old price
}
db = 400 // writer: now the truth

fmt.Println("database", db, "cache", cache)
```

The truth first, the copy second. And with a database transaction, delete after the **commit**: before it, other people still read the old value.
:::

::: predict Three copies of the server
Each of your three servers has its own cache in memory, with a TTL of five minutes. A price changes on server 1, which deletes its own copy. What do visitors see during the next minutes?
---
It depends on the server they reach. Server 1 shows the new price; the other two may show the old one for up to five minutes. A person who reloads the page can see the price jump back and forth. Use a shared cache, send a message to all copies, or make the TTL short.
:::

::: exercise Refuse the late reader
Give each price a version that grows with every change. Write `Put(p Price)` for a cache that keeps only the newest version, and does not go back when a late reader arrives.
---
```go run
type Price struct {
	Cents   int
	Version int
}

type Cache struct{ now Price }

func (c *Cache) Put(p Price) bool {
	if p.Version <= c.now.Version {
		return false
	}
	c.now = p
	return true
}

c := &Cache{}
old := Price{350, 1}                     // the reader saw this
fmt.Println(c.Put(Price{400, 2}), c.now) // the writer
fmt.Println(c.Put(old), c.now)           // the reader, too late
```

The writer here puts the new version in, and does not delete. The cache must remember a version to be able to refuse an older one.
:::

::: quiz You change a price in the database. What do you do with the copy in the cache?
- [x] Delete it after the change is committed
- [ ] Delete it before you change the database
- [ ] Nothing, the cache will notice the change
---
A cache does not watch the database. Deleting before the change leaves a wide gap in which a reader brings the old value back. After the commit, the next reader gets the new one.
:::
