---
title: "Layers: three reasons to change"
key: Layers
lead: "HTTP, the rules of your business, and the database change for different reasons and at different times. Keep them apart, and let the rules know nothing about the other two."
hook: "The waiter does not cook, and the cook does not ask at which table you sit. So you can repaint the dining room without changing the soup."
roots: change
links: "small-interfaces: the rules ask for the one or two methods they need; fakes: how the rules are tested without a database; project-layout: where the packages go; monolith-or-services: a clean border inside is worth more than a network between"
terms: "layer = code that changes for one reason and talks only to its neighbours; transport = the layer that speaks HTTP; storage = the layer that keeps data; dependency = when one package imports another, it depends on it"
docs: "Organizing a Go module: server project | https://go.dev/doc/modules/layout; Go Code Review Comments: interfaces | https://go.dev/wiki/CodeReviewComments#interfaces"
---
```scene alt="A restaurant from the side: Dev, the waiter, at a small window. Behind it Tara cooks at a pot. Behind her stands a shelf with jars. Two thin walls separate the three."
ground(204); person(48,202,{who:'dev',look:'r',pose:'give',mood:'happy'}); path('M76 116H108L104 122H80Z',{fill:'w'}); line(116,44,116,92); line(116,136,116,204); line(110,136,124,136,{sw:3}); person(150,202,{who:'tara',look:'r',hr:[184,140]}); path('M174 148H208V172H174Z',{fill:'y'}); line(168,148,214,148,{sw:3}); line(184,140,190,148); path('M184 138Q180 130 186 124M196 138Q192 130 198 124',{c:'dim'}); box(176,176,30,28,'',{fill:'s',r:2}); line(226,44,226,204); cabinet(240,92,['rice','salt','tea','peas'],{w:62,rh:28,mono:false,size:13.5}); text(58,34,'waiter',{size:14,c:'soft'}); text(170,34,'cook',{size:14,c:'soft'}); text(272,34,'store',{size:14,c:'soft'})
```

::: why
Look at why code gets changed. A new app wants the answer in another form: that is about HTTP. The shop decides that orders over 1000 ship for free: that is a **rule**. The table is split in two because it grew: that is about storage. If all three live in one function, each change makes you read, and maybe break, the other two. Code that changes together should stand together, and code that changes for another reason should stand somewhere else.
:::

## Rules in the middle | the rules | plain Go, no HTTP and no SQL

This package knows what an order is and what may be done with it. Look at the imports: nothing about the web, nothing about a database.

```go test type file=orders/orders.go quiet hl=20-23
package orders

import "errors"

var (
	ErrNotFound = errors.New("no such order")
	ErrShipped  = errors.New("already shipped")
)

type Order struct {
	ID     int
	Status string
}

type Shop struct{ store Store }

func NewShop(s Store) *Shop { return &Shop{s} }

// Store is what the rules need from a place that keeps orders.
type Store interface {
	Load(id int) (Order, error)
	Save(o Order) error
}

func (s *Shop) Cancel(id int) error {
	o, err := s.store.Load(id)
	if err != nil {
		return err
	}
	if o.Status == "shipped" {
		return ErrShipped
	}
	o.Status = "cancelled"
	return s.store.Save(o)
}
```

`Cancel` reads like the sentence that a shopkeeper would say. The [interface](@small-interfaces) is written here, by the one who **needs** it, and it has two methods because the rule needs two.

## Arrows point inward | inward | the outside imports the rules, never back

The transport layer translates: a path into an id, an error of the shop into a status. It decides nothing about orders.

```go test file=web/web.go with=orders/orders.go quiet hl=16-20
package web

import (
	"errors"
	"net/http"
	"strconv"

	"example.com/course/orders"
)

func New(shop *orders.Shop) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /orders/{id}/cancellation",
		func(w http.ResponseWriter, r *http.Request) {
			id, _ := strconv.Atoi(r.PathValue("id"))
			switch err := shop.Cancel(id); {
			case errors.Is(err, orders.ErrNotFound):
				http.Error(w, "no such order", 404)
			case errors.Is(err, orders.ErrShipped):
				http.Error(w, "already shipped, return it instead", 409)
			case err != nil:
				http.Error(w, "something broke on our side", 500)
			default:
				w.WriteHeader(204)
			}
		})
	return mux
}
```

`web` imports `orders`. `orders` does not import `web`, and Go would refuse a circle of imports anyway. So the rules can be read, tested and used without any server.

```scene w=640 h=200 alt="Three boxes: web on the left, orders in the middle in colour, storage on the right. Arrows from web and from storage both point to orders." cap="Both sides know the rules. The rules know neither side."
box(40,62,150,70,'web\nHTTP, JSON, status',{size:14}); box(245,48,150,98,'orders\nthe rules\n+ interface Store',{fill:'y',size:15}); box(450,62,150,70,'storage\nSQL, rows',{size:14}); arrow([192,97],[241,97],{sw:3}); arrow([448,97],[399,97],{sw:3}); text(217,84,'imports',{size:13,c:'soft'}); text(424,84,'imports',{size:13,c:'soft'}); text(320,184,'main knows all three and connects them',{size:14,c:'soft'}); path('M115 136V168H172',{c:'dim',dash:true}); path('M525 136V168H468',{c:'dim',dash:true})
```

## The sides can be exchanged | exchange | another store, another way in

Because `Shop` asks only for two methods, anything that has them will do. Here the store is a map, and the same rule is used from the web and without it:

```go run with=orders/orders.go,web/web.go
package main

import (
	"fmt"
	"net/http/httptest"

	"example.com/course/orders"
	"example.com/course/web"
)

type mapStore map[int]orders.Order

func (m mapStore) Load(id int) (orders.Order, error) {
	o, ok := m[id]
	if !ok {
		return o, orders.ErrNotFound
	}
	return o, nil
}

func (m mapStore) Save(o orders.Order) error {
	m[o.ID] = o
	return nil
}

func main() {
	shop := orders.NewShop(mapStore{
		7: {ID: 7, Status: "new"}, 8: {ID: 8, Status: "shipped"},
	})

	h := web.New(shop)
	for _, id := range []string{"7", "8", "9"} {
		r := httptest.NewRequest("POST", "/orders/"+id+"/cancellation", nil)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		fmt.Println("web:", id, w.Code)
	}
	fmt.Println("no web:", shop.Cancel(8))
}
```

In a test, the map is a [fake](@fakes). In production, a type with the same two methods speaks to [PostgreSQL](@go-and-sql). `main` is the only place that knows which one it is. (With a real database, another request may change the order between `Load` and `Save`. How to close that gap comes with [isolation](@isolation).)

## A layer must earn its place | no more | no layer that only passes on

A small tool with two handlers and no rules needs none of this: one file, SQL in the handler, done. Split when you feel the pain that the split removes. Signs that you should: a rule is copied into a second handler, or a test needs a database only to check a sum. A sign that you went too far: functions that do nothing but call the next one with the same name.

::: trap The inside leaks out
```go run
type Row struct {
	ID       int
	PassHash string
}

find := func(id int) (Row, error) { return Row{}, sql.ErrNoRows }

h := func(w http.ResponseWriter, r *http.Request) {
	row, err := find(9)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	json.NewEncoder(w).Encode(row)
}
w := httptest.NewRecorder()
h(w, httptest.NewRequest("GET", "/users/9", nil))
fmt.Print(w.Code, " ", w.Body)
```

The handler should say 404, but it got an error in the language of the database and did not know it. The next handler will learn about `sql.ErrNoRows`, and then changing the storage means changing the web. Translate at the border: storage turns `sql.ErrNoRows` into `ErrNotFound`, and web turns `ErrNotFound` into 404.
:::

::: predict Where does it belong?
Say "web", "rules" or "storage" for each: (a) an order over 1000 ships for free, (b) the body may have at most 64 KB, (c) names are compared without upper and lower case when searching, (d) a cancelled order cannot be shipped.
---
(a) rules. (b) web: it is about requests. (d) rules. (c) can be argued: what counts as the same name is a rule, how to search fast is storage. When you are unsure, ask who would request the change: the shopkeeper, or a technician?
:::

::: exercise Test the rule without a server
Write a test for `Cancel`: an order with the status "new" becomes "cancelled", and a shipped one gives `ErrShipped` and stays as it was. Use a map as the store.
---
```go test with=orders/orders.go file=orders/orders_test.go args="-v"
package orders

import (
	"errors"
	"testing"
)

type fake map[int]Order

func (f fake) Load(id int) (Order, error) { return f[id], nil }
func (f fake) Save(o Order) error         { f[o.ID] = o; return nil }

func TestCancel(t *testing.T) {
	store := fake{1: {1, "new"}, 2: {2, "shipped"}}
	shop := NewShop(store)
	if err := shop.Cancel(1); err != nil || store[1].Status != "cancelled" {
		t.Errorf("new order: got %v, %v", store[1], err)
	}
	if err := shop.Cancel(2); !errors.Is(err, ErrShipped) {
		t.Errorf("shipped order: got %v, want ErrShipped", err)
	}
	if store[2].Status != "shipped" {
		t.Errorf("shipped order was changed: %v", store[2])
	}
}
```
:::

::: quiz The interface `Store` stands in the package `orders`, not in the storage package. Why?
- [ ] Because Go allows interfaces only where they are used
- [ ] Because the storage package has no types of its own
- [x] Because the rules need it, so they say what they need, and import nothing
---
If the interface lived in storage, the rules would have to import storage, and the arrow would point outward. In Go a type fits an interface without naming it, so the storage type needs no line about it.
:::
