---
title: "Mutex: one at a time"
key: Mutex
lead: A mutex is a lock that only one goroutine can hold. Whoever wants to use the shared data takes the lock first and gives it back after. Hold it short, and never forget to give it back.
hook: "One changing room, one key. Whoever has the key goes in, and the others wait outside."
roots: many, truth
links: "data-races: the trouble that a lock prevents; defer: gives the lock back on every way out; transactions: a database locks rows for the same reason; idempotency: check and save must be one step; caching: a shared cache is a map with a lock"
terms: "mutex = a lock that one goroutine at a time can hold, short for mutual exclusion; critical section = the code between Lock and Unlock; deadlock = everybody waits for somebody else, and nothing moves any more; atomic operation = one read-change-write that the processor does without a gap"
docs: "Package sync | https://pkg.go.dev/sync#Mutex; Package sync/atomic | https://pkg.go.dev/sync/atomic"
---
```scene alt="Meera is in a changing room behind a locked door. Ravi and Dev wait in line outside. The sign on the room says 1 at a time."
ground(204); box(190,40,122,164,'',{fill:'s',r:3}); person(272,202,{who:'meera',look:'r',mood:'happy',pose:'cheer'}); box(196,74,42,130,'',{fill:'w',r:2}); lock(217,142,1); box(196,46,110,22,'1 at a time',{fill:'w',size:13.5,r:3}); person(142,202,{who:'ravi',look:'r',mood:'calm',pose:'hips'}); person(60,202,{who:'dev',look:'r',mood:'think',pose:'think'})
```

::: why
Some data has to be shared: one list of visitors, one table of free seats. A change to it takes several steps, and in the middle of them the data is not right. If anyone looks or writes at that moment, the damage of the [last lesson](@data-races) happens. The steps cannot be made into one. But we can agree that nobody comes in while somebody is in the middle. An agreement needs something that all look at, and that is the lock.
:::

## Lock, use, unlock | Lock, Unlock | one holds it, the others wait

```go run race type hl=2,7-8
type Visits struct {
	mu    sync.Mutex // guards pages
	pages map[string]int
}

func (v *Visits) Add(page string) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.pages[page]++
}

v := &Visits{pages: map[string]int{}}
var wg sync.WaitGroup
for range 100 {
	wg.Go(func() { v.Add("home") })
}
wg.Wait()
fmt.Println(v.pages["home"])
```

`Lock` returns at once if the lock is free. If not, the goroutine sleeps until it gets the lock. `defer v.mu.Unlock()` right after it gives the lock back on every way out, also after an early `return` or a panic. A mutex needs no setup: its [zero value](@zero-values) is an open lock.

## Guard the data, not the code | data and lock together | every use of the data takes the lock

The lock does not know what it protects. It works only if **everyone** who touches the data takes it, and that includes those who only read. So keep the two side by side in one struct, with small letters, and let nobody in except through methods.

What must stay true together belongs into **one** locked step:

```go run hl=8-13
type Account struct {
	mu      sync.Mutex
	balance int
}

// Withdraw checks and pays in one step.
func (a *Account) Withdraw(n int) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.balance < n {
		return false
	}
	a.balance -= n
	return true
}

a := &Account{balance: 100}
var paid atomic.Int64
var wg sync.WaitGroup
for range 50 {
	wg.Go(func() {
		if a.Withdraw(30) {
			paid.Add(30)
		}
	})
}
wg.Wait()
fmt.Println("paid out:", paid.Load(), "left:", a.balance)
```

If `Balance()` and `Pay(n)` were two methods, each with its own lock, there would be no data race, and still two goroutines could both see 100 and both take 80. No data race does not mean no mistake.

## Keep it short | hold it briefly | no waiting while you hold the lock

While you hold the lock, all others stand still. So do slow things before or after: prepare the value, take the lock, store it, let go.

```go run vary
var mu sync.Mutex
slow := func() { time.Sleep(20 * time.Millisecond) } // a network call

ten := func(job func()) time.Duration {
	start := time.Now()
	var wg sync.WaitGroup
	for range 10 {
		wg.Go(job)
	}
	wg.Wait()
	return time.Since(start).Round(10 * time.Millisecond)
}

fmt.Println("wait inside: ", ten(func() { mu.Lock(); slow(); mu.Unlock() }))
fmt.Println("wait outside:", ten(func() { slow(); mu.Lock(); mu.Unlock() }))
```

If very many goroutines read and few write, `sync.RWMutex` can help. It lets any number of readers in together with `RLock`, and a writer alone with `Lock`. It has more to keep track of than a plain mutex, so for very short sections it can even be slower. Begin with `Mutex` and change only after you have [measured](@benchmarks).

## Smaller tools | Once and atomic | do it one time, count without a lock

Two common cases have a tool of their own.

**Do it once**, at the first use, however many ask at the same time:

```go run
settings := sync.OnceValue(func() string {
	fmt.Println("reading the file")
	return "language=en"
})

var wg sync.WaitGroup
for range 3 {
	wg.Go(func() { settings() })
}
wg.Wait()
fmt.Println(settings())
```

**One number**: the types in `sync/atomic` change it in one step that cannot be cut open. That is what `paid` was above.

```go run
var visitors atomic.Int64
var wg sync.WaitGroup
for range 1000 {
	wg.Go(func() { visitors.Add(1) })
}
wg.Wait()
fmt.Println(visitors.Load())
```

An atomic is right for a single number or flag. As soon as two values must fit together, take a mutex.

::: trap A copied lock is another lock
```go plain file=main.go
package main

import (
	"fmt"
	"sync"
)

type Counter struct {
	mu sync.Mutex
	n  int
}

func (c Counter) Add() { // no star!
	c.mu.Lock()
	defer c.mu.Unlock()
	c.n++
}

func main() {
	var c Counter
	c.Add()
	fmt.Println(c.n)
}
```

```sh run with=main.go exit=1
$ go run .
$ go vet .
```

With a value receiver, each call gets a copy of the counter **and** of the lock. Everybody locks a door of their own. `go vet` sees it. A struct with a mutex inside always travels as a [pointer](@value-or-pointer).
:::

::: predict What happens here?
```go panic="all goroutines are asleep - deadlock!"
type List struct {
	mu    sync.Mutex
	items []string
}

func (l *List) Len() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.items)
}

func (l *List) Add(x string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.Len() < 10 {
		l.items = append(l.items, x)
	}
}

l := &List{}
l.Add("soup")
```
---
`Add` holds the lock and calls `Len`, which wants the same lock. A Go mutex does not ask who holds it, so `Len` waits for `Add`, and `Add` waits for `Len`. That is a **deadlock**. Here Go notices it, because nobody else is running. In a busy server only some goroutines would hang, in silence. The cure: inside, use `len(l.items)`, or a small helper that says in its comment that the lock must be held.
:::

::: exercise A safe stock
Write a type `Stock` with `Add(item string, n int)` and `Take(item string) bool`. `Take` removes one piece and says false if there is none. Test it with `-race`: 10 pieces, 50 buyers.
---
```go run race
type Stock struct {
	mu    sync.Mutex
	items map[string]int
}

func (s *Stock) Add(item string, n int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.items == nil {
		s.items = map[string]int{}
	}
	s.items[item] += n
}

func (s *Stock) Take(item string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.items[item] == 0 {
		return false
	}
	s.items[item]--
	return true
}

var s Stock
s.Add("rice", 10)
var sold atomic.Int64
var wg sync.WaitGroup
for range 50 {
	wg.Go(func() {
		if s.Take("rice") {
			sold.Add(1)
		}
	})
}
wg.Wait()
fmt.Println("sold:", sold.Load())
```

The question "is there one?" and the answer "then I take it" are in the same locked step.
:::

::: quiz Which goroutines must take the lock?
- [ ] Only those that write
- [ ] Only those that keep the data for a long time
- [x] All that touch the data while others might change it, readers too
---
A reader without the lock can see a half finished change. The lock is an agreement, and it holds only if all keep to it.
:::
