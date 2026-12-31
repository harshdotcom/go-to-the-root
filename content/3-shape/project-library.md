---
title: "Project: a lending library"
key: Lending library
lead: You build a small library that lends books. It has its own errors, an interface for storage, and a border between rules and storage that you will meet again in every backend.
hook: "The desk knows the rules. Where the books are kept is somebody else's business."
roots: change, failure
links: "small-interfaces: the desk asks its store for two things only; wrapping-errors: a sentinel and an error type in real use; layers: this shape, grown up; fakes: another store for tests; project-bookings: the same questions with a real database"
terms: "domain = the rules of the thing itself, here lending, without storage or screen; constructor = an ordinary function, usually called New, that builds a value ready to use"
docs: "Organizing a Go module | https://go.dev/doc/modules/layout; Code review comments: Interfaces | https://go.dev/wiki/CodeReviewComments#interfaces"
---
```scene alt="Tara stands behind a library desk and hands a book to Om. Behind her is a shelf with books."
ground(204); box(214,40,96,162,'',{fill:'s'}); for (const y of [92,144]) line(214,y,310,y); const b=(x,y,h,f)=>box(x,y-h,12,h,'',{fill:f,r:1}); [['b',36],['w',40],['r',32],['w',38],['g',36]].forEach(([f,h],i)=>b(222+i*13,92,h,f)); [['w',38],['y',34],['b',40]].forEach(([f,h],i)=>b(222+i*13,144,h,f)); [['r',36],['w',34],['g',40],['b',36],['w',30],['y',38]].forEach(([f,h],i)=>b(220+i*14,202,h,f)); person(180,202,{who:'tara',look:'l',mood:'happy',hr:[140,122]}); box(104,132,64,70,'',{fill:'w'}); box(98,126,76,8,'',{fill:'w',r:2}); box(116,98,24,28,'',{fill:'y',r:2}); line(121,98,121,126); person(58,202,{who:'om',look:'r',mood:'happy',pose:'give'}); text(58,62,'one, please',{size:14})
```

::: why
A program for lending books has two kinds of knowledge. The **rules**: a book can be with one person at a time. And the **storage**: where the list is kept. The rules change when the library decides so. The storage changes when you move from memory to a file or a [database](@why-databases). Two reasons to change should not sit in the same code, or each change puts the other at risk.
:::

## Draw the border first | rules and store | the rules own the interface

```scene w=640 h=190 alt="Three boxes from left to right: main, library with the rules, and memory with the map. Between library and memory is a socket called Store that belongs to library. Arrows go from main to library, and from memory to the socket." cap="`library` says what it needs from a store. It never imports `memory`."
box(20,60,120,70,'main',{mono:true,fill:'w'}); text(80,154,'puts it together',{size:14,c:'soft'}); box(230,40,170,110,'',{fill:'y'}); text(315,68,'library',{mono:true,size:16}); text(315,94,'the rules',{size:14}); text(315,114,'the errors',{size:14}); box(384,74,64,42,'Store',{mono:true,fill:'w',size:14}); arrow([142,95],[226,95]); box(520,60,104,70,'memory',{mono:true,fill:'w'}); text(572,154,'keeps the books',{size:14,c:'soft'}); arrow([518,95],[452,95],{label:'fits'}); arrow([80,58],[572,58],{bend:-.09}); text(326,22,'main knows both',{size:14,c:'soft'})
```

First the errors. "No such book" is a plain fact, so it is a sentinel. For "somebody has it" the desk wants to know who, so it is a type.

```go plain file=library/errors.go
package library

import (
	"errors"
	"fmt"
)

// ErrNoBook means that no book has this number.
var ErrNoBook = errors.New("no such book")

// OnLoanError means that somebody has the book already.
type OnLoanError struct {
	Title string
	By    string
}

func (e *OnLoanError) Error() string {
	return fmt.Sprintf("%q is with %s", e.Title, e.By)
}
```

## The rules | one place | lending rules, and no word of storage

```go plain file=library/library.go
// Package library lends books, one person at a time.
package library

import "fmt"

type Book struct {
	ID    int
	Title string
	By    string // who has it, empty if it is on the shelf
}

// Store keeps the books. Get returns ErrNoBook if there is none.
type Store interface {
	Get(id int) (Book, error)
	Put(b Book) error
}

type Library struct{ store Store }

func New(s Store) *Library { return &Library{store: s} }

func (l *Library) Lend(id int, to string) error {
	b, err := l.store.Get(id)
	if err != nil {
		return fmt.Errorf("lend book %d: %w", id, err)
	}
	if b.By != "" {
		return fmt.Errorf("lend: %w", &OnLoanError{b.Title, b.By})
	}
	b.By = to
	return l.store.Put(b)
}

func (l *Library) Return(id int) error {
	b, err := l.store.Get(id)
	if err != nil {
		return fmt.Errorf("return book %d: %w", id, err)
	}
	b.By = ""
	return l.store.Put(b)
}
```

`Store` stands here because this package **uses** it. It has two methods, because the rules need no more. The field `store` begins with a small letter, so no other package can reach the books through a `Library` and go around the rules.

## One store | memory | a map that fits the socket

```go plain file=memory/memory.go
// Package memory keeps books in a map. They are gone when the
// program stops.
package memory

import "example.com/course/library"

type Books struct{ byID map[int]library.Book }

func New(books ...library.Book) *Books {
	m := &Books{byID: map[int]library.Book{}}
	for _, b := range books {
		m.byID[b.ID] = b
	}
	return m
}

func (m *Books) Get(id int) (library.Book, error) {
	b, ok := m.byID[id]
	if !ok {
		return library.Book{}, library.ErrNoBook
	}
	return b, nil
}

func (m *Books) Put(b library.Book) error {
	m.byID[b.ID] = b
	return nil
}
```

`books ...library.Book` takes any number of books and makes a slice of them. Look at the [direction of the imports](@packages): `memory` knows `library`, and `library` has never heard of `memory`.

## Put it together | main connects | only main knows all the parts

```go run type file=main.go with=library/errors.go,library/library.go,memory/memory.go
package main

import (
	"errors"
	"fmt"

	"example.com/course/library"
	"example.com/course/memory"
)

func say(err error) {
	if e, ok := errors.AsType[*library.OnLoanError](err); ok {
		fmt.Printf("Please ask %s for it.\n", e.By)
		return
	}
	switch {
	case err == nil:
		fmt.Println("Done.")
	case errors.Is(err, library.ErrNoBook):
		fmt.Println("We do not have that one.")
	default:
		fmt.Println("Something broke:", err)
	}
}

func main() {
	desk := library.New(memory.New(
		library.Book{ID: 1, Title: "Go"},
		library.Book{ID: 2, Title: "Maps"},
	))
	say(desk.Lend(1, "Asha"))
	say(desk.Lend(1, "Ravi"))
	say(desk.Lend(9, "Ravi"))
	say(desk.Return(1))
	say(desk.Lend(1, "Ravi"))
}
```

`main` turns errors into sentences for people, and nothing below it prints. When you put a web server in front, only this file changes: the same errors become [status codes](@status-codes).

::: trap The store that knows the rules
It is tempting to check "is it lent?" inside `Put`, because the map is right there. Then a second store has to repeat the check, and one day the two differ. Ask of every line: would it still be true if the books were kept on paper? If yes, it belongs to the rules.
:::

::: predict What if the store breaks?
A new store that writes to disk returns the error `disk full` from `Put`. What does the reader at the desk see, and which files must change?
---
"Something broke: disk full", from the `default` case. No file has to change. `Lend` passes on what it gets, and `say` has a place for everything it does not know. That is why the `default` was written before anybody had such an error.
:::

::: exercise Count every write
Without touching `library` or `memory`, make a store that counts how often `Put` is called and leaves everything else to another store. [Embedding](@embedding) helps.
---
```go run with=library/errors.go,library/library.go,memory/memory.go
package main

import (
	"fmt"

	"example.com/course/library"
	"example.com/course/memory"
)

type Counting struct {
	library.Store
	Puts int
}

func (c *Counting) Put(b library.Book) error {
	c.Puts++
	return c.Store.Put(b)
}

func main() {
	store := &Counting{Store: memory.New(library.Book{ID: 1, Title: "Go"})}
	desk := library.New(store)
	fmt.Println(desk.Lend(1, "Asha"), desk.Lend(1, "Ravi"))
	fmt.Println("writes:", store.Puts)
}
```

`Get` is borrowed from the inner store. The second `Lend` was refused before it came to a write. Measuring, caching and logging can be put around a store in the same way.
:::

::: quiz Why is the interface `Store` defined in `library` and not in `memory`?
- [ ] Because interfaces must be in the first package that is compiled
- [x] Because `library` uses it, so it says what it needs
- [ ] Because `memory` would have to export it
---
The user of an interface knows how little it needs. If `memory` defined it, `library` would have to import `memory`, and a second store would have to import the first.
:::
