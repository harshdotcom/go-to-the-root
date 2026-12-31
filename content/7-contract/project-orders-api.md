---
title: "Project: an orders API that keeps its word"
key: "Project: API"
lead: You build the whole contract once, in four small files. Clear addresses, honest status codes, parsed input, pages, keys for retries, middleware, and tests that prove it.
hook: "Before a shop opens, someone walks through as the first customer and tries every door."
roots: trust, failure
links: "testing: tables of cases, here one per promise; mutex: many requests touch one store at the same time; project-bookings: the same kind of API on a real database; graceful-shutdown: how this server should stop"
terms: "contract test = a test that calls the API from outside and checks what it promises"
docs: "net/http/httptest | https://pkg.go.dev/net/http/httptest; Problem Details, RFC 9457 | https://www.rfc-editor.org/rfc/rfc9457.html"
---
```scene alt="Zoya, with a check list, tries the door of a new shop called orders before it opens. Three ticks are already on the list."
ground(204); path('M160 74H306V204H160Z',{fill:'w'}); path('M152 74H314L302 48H164Z',{fill:'y'}); text(233,67,'orders',{size:16,free:true}); door(196,204,{w:42,h:92}); box(234,104,58,44,'',{fill:'b'}); line(263,104,263,148); const z=person(116,202,{who:'zoya',look:'r',mood:'happy',hr:[160,158],hl:[88,128]}); paper(34,82,56,74,'',{}); for (const y of [100,118,136]) { tick(48,y,6); line(60,y,80,y,{c:'dim'}); } text(62,60,'every door',{size:14,c:'soft'})
```

::: why
You now know the parts one by one. The hard thing is to keep them all at the same time, in every handler, also in the one you write tired on a Friday. That works only if the shared things stand in one place, and if a test plays the stranger and tries what strangers try. The store is in memory, so everything is lost when the program stops. That is the reason for the [next branch](@why-databases).
:::

## Write the promise first | promise first | addresses and codes before code

| Request | Good answer | Other answers |
|---|---|---|
| `POST /orders`, with `Idempotency-Key` | 201 and `Location` | 400, 422 |
| `GET /orders?after=...&limit=...` | 200, a page | 400 |
| `GET /orders/{id}` | 200 | 404 |
| `POST /orders/{id}/cancellation` | 200, also the second time | 404, 409 |

Every error is a [problem](@error-answers). Everybody gets an `X-Request-Id`.

## The store knows the rules | the store | one lock, no HTTP

```go test file=store.go quiet type hl=30-37
package main

import (
	"errors"
	"sync"
)

var (
	ErrNotFound = errors.New("no such order")
	ErrShipped  = errors.New("already shipped")
	ErrKeyUsed  = errors.New("key was used for another order")
)

type NewOrder struct {
	Item string `json:"item"`
	Qty  int    `json:"qty"`
}

type Order struct {
	ID int `json:"id"`
	NewOrder
	Status string `json:"status"`
}

type Store struct {
	mu     sync.Mutex
	orders []Order        // order n stands at index n-1
	keys   map[string]int // idempotency key -> order id
}

func (s *Store) Add(key string, in NewOrder) (Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id, ok := s.keys[key]; ok {
		old := s.orders[id-1]
		if old.NewOrder != in {
			return Order{}, ErrKeyUsed
		}
		return old, nil
	}
	o := Order{ID: len(s.orders) + 1, NewOrder: in, Status: "new"}
	s.orders = append(s.orders, o)
	s.keys[key] = o.ID
	return o, nil
}

func (s *Store) After(id, limit int) []Order {
	s.mu.Lock()
	defer s.mu.Unlock()
	from := min(max(id, 0), len(s.orders))
	to := min(from+limit, len(s.orders))
	return append([]Order{}, s.orders[from:to]...)
}

func (s *Store) Cancel(id int) (Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || id > len(s.orders) {
		return Order{}, ErrNotFound
	}
	o := &s.orders[id-1]
	if o.Status == "shipped" {
		return Order{}, ErrShipped
	}
	o.Status = "cancelled"
	return *o, nil
}
```

`After` copies the page, so that nobody reads the shared slice after the lock is open. The list is never nil, so the JSON says `[]` and not `null`.

## The web translates | the web | parse, call, turn errors into codes

All handlers have the same signature here: they **return** an error, and one function, `ServeHTTP` on `api`, turns every error into a problem. So no handler can forget it.

```go test file=web.go with=store.go quiet hl=17-38
package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
)

type Problem struct {
	Title  string   `json:"title"`
	Status int      `json:"status"`
	Errors []string `json:"errors,omitempty"`
}

func (p Problem) Error() string { return p.Title }

type api func(w http.ResponseWriter, r *http.Request) error

func (h api) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	err := h(w, r)
	if err == nil {
		return
	}
	p, ok := errors.AsType[Problem](err)
	switch {
	case ok:
	case errors.Is(err, ErrNotFound):
		p = Problem{Title: err.Error(), Status: 404}
	case errors.Is(err, ErrShipped):
		p = Problem{Title: err.Error(), Status: 409}
	case errors.Is(err, ErrKeyUsed):
		p = Problem{Title: err.Error(), Status: 422}
	default:
		slog.Error("inside", "err", err)
		p = Problem{Title: "something broke on our side", Status: 500}
	}
	send(w, p.Status, "application/problem+json", p)
}

func send(w http.ResponseWriter, code int, kind string, v any) {
	w.Header().Set("Content-Type", kind)
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func parseOrder(w http.ResponseWriter, r *http.Request) (NewOrder, error) {
	var in NewOrder
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10_000))
	if d.Decode(&in) != nil {
		return in, Problem{Title: "the body is not a JSON order", Status: 400}
	}
	bad := Problem{Title: "please correct the order", Status: 422}
	if in.Item == "" {
		bad.Errors = append(bad.Errors, "item: must not be empty")
	}
	if in.Qty < 1 || in.Qty > 100 {
		bad.Errors = append(bad.Errors, "qty: from 1 to 100")
	}
	if bad.Errors != nil {
		return in, bad
	}
	return in, nil
}

type web struct{ store *Store }

const js = "application/json"

func (h web) create(w http.ResponseWriter, r *http.Request) error {
	in, err := parseOrder(w, r)
	if err != nil {
		return err
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" || len(key) > 100 {
		return Problem{Title: "Idempotency-Key: 1 to 100 bytes", Status: 400}
	}
	o, err := h.store.Add(key, in)
	if err != nil {
		return err
	}
	w.Header().Set("Location", "/orders/"+strconv.Itoa(o.ID))
	send(w, 201, js, o)
	return nil
}

func (h web) list(w http.ResponseWriter, r *http.Request) error {
	after, err := strconv.Atoi(cmp.Or(r.FormValue("after"), "0"))
	if err != nil {
		return Problem{Title: "after: not a cursor of ours", Status: 400}
	}
	limit, err := strconv.Atoi(r.FormValue("limit"))
	if err != nil || limit < 1 {
		limit = 20
	}
	limit = min(limit, 100)
	var page struct {
		Orders []Order `json:"orders"`
		Next   string  `json:"next,omitempty"`
	}
	page.Orders = h.store.After(after, limit+1)
	if len(page.Orders) > limit {
		page.Orders = page.Orders[:limit]
		page.Next = strconv.Itoa(page.Orders[limit-1].ID)
	}
	send(w, 200, js, page)
	return nil
}

func (h web) show(w http.ResponseWriter, r *http.Request) error {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id < 1 {
		return ErrNotFound
	}
	found := h.store.After(id-1, 1)
	if len(found) == 0 {
		return ErrNotFound
	}
	send(w, 200, js, found[0])
	return nil
}

func (h web) cancel(w http.ResponseWriter, r *http.Request) error {
	id, _ := strconv.Atoi(r.PathValue("id")) // 0 is never an order
	o, err := h.store.Cancel(id)
	if err != nil {
		return err
	}
	send(w, 200, js, o)
	return nil
}

func routes(s *Store) http.Handler {
	h, mux := web{s}, http.NewServeMux()
	mux.Handle("POST /orders", api(h.create))
	mux.Handle("GET /orders", api(h.list))
	mux.Handle("GET /orders/{id}", api(h.show))
	mux.Handle("POST /orders/{id}/cancellation", api(h.cancel))
	return mux
}
```

The ids grow and are unique, so the last id is a good enough cursor here. The answer calls it `next`, and nothing promises that it will always be a number.

The last file holds the [middleware](@middleware) and `main`:

```go test file=main.go with=store.go,web.go quiet
package main

import (
	"log/slog"
	"net/http"
	"time"
	"uuid"
)

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func watched(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, sw := uuid.New().String(), &statusWriter{w, 200}
		w.Header().Set("X-Request-Id", id)
		defer func() {
			if v := recover(); v != nil {
				slog.Error("panic", "id", id, "value", v)
				http.Error(sw, "something broke on our side", 500)
			}
			slog.Info(r.Method+" "+r.URL.Path, "status", sw.status, "id", id)
		}()
		next.ServeHTTP(sw, r)
	})
}

func newServer() (*Store, http.Handler) {
	s := &Store{keys: map[string]int{}}
	return s, watched(routes(s))
}

func main() {
	_, h := newServer()
	srv := &http.Server{Addr: "localhost:8080", Handler: h,
		ReadTimeout: 5 * time.Second, WriteTimeout: 10 * time.Second}
	slog.Error("stopped", "err", srv.ListenAndServe())
}
```

## A test plays the stranger | the tests | each line is one promise

```go test with=store.go,web.go,main.go file=api_test.go args="-v" hl=27-39
package main

import (
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestContract(t *testing.T) {
	slog.SetDefault(slog.New(slog.DiscardHandler))
	store, h := newServer()
	call := func(method, path, key, body string) (int, string) {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("Idempotency-Key", key)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code, w.Body.String()
	}
	pen := `{"item": "pen", "qty": 2}`
	ink := `{"item": "ink", "qty": 1}`
	stop := "/orders/1/cancellation"
	for _, c := range []struct {
		method, path, key, body string
		code                    int
		has                     string
	}{
		{"POST", "/orders", "k1", pen, 201, `"id":1`},
		{"POST", "/orders", "k1", pen, 201, `"id":1`}, // a retry
		{"POST", "/orders", "k1", ink, 422, "key"},    // key reused
		{"POST", "/orders", "k2", pen, 201, `"id":2`},
		{"POST", "/orders", "k3", `pen`, 400, "JSON"},
		{"POST", "/orders", "k3", `{}`, 422, "qty"},
		{"POST", "/orders", "", pen, 400, "Key"},
		{"GET", "/orders?limit=1", "", "", 200, `"next":"1"`},
		{"GET", "/orders?limit=1&after=1", "", "", 200, `"id":2`},
		{"GET", "/orders?after=pen", "", "", 400, "cursor"},
		{"GET", "/orders/99", "", "", 404, "no such"},
		{"POST", stop, "", "", 200, "cancelled"},
		{"POST", stop, "", "", 200, "cancelled"}, // again
	} {
		code, body := call(c.method, c.path, c.key, c.body)
		if code != c.code || !strings.Contains(body, c.has) {
			t.Errorf("%s %s %s: got %d %s, want %d with %s",
				c.method, c.path, c.body, code, body, c.code, c.has)
		}
	}
	store.orders[1].Status = "shipped"
	if code, _ := call("POST", "/orders/2/cancellation", "", ""); code != 409 {
		t.Errorf("cancel a shipped order: got %d, want 409", code)
	}
}
```

And once by hand, over a real connection:

```sh run vary pause=4 with=store.go,web.go,main.go
$ go run . 2> log.txt &
$ curl -si localhost:8080/orders -H 'Idempotency-Key: k1' \
  -d '{"item": "pen", "qty": 2}'
$ curl -s localhost:8080/orders -H 'Idempotency-Key: k2' -d '{"qty": 500}'
$ curl -s 'localhost:8080/orders?limit=10'
$ cat log.txt
```

::: trap The answers that you did not write
```sh run vary pause=4 with=store.go,web.go,main.go
$ go run . 2> log.txt &
$ curl -si localhost:8080/nothing | grep -v Date
$ curl -si -X DELETE localhost:8080/orders | grep -v Date
```

`ServeMux` makes its own 404 and 405, as plain text, and so does our own 500 after a panic. A client that expects a problem for every error stumbles here. Say so in your documentation, or add a middleware that rewrites them. Test the addresses that you do **not** have, too.
:::

::: predict Two copies of the same POST arrive at once
Two goroutines call `Add` with the same key and the same order at the same moment. How many orders are made? And what if two copies of this **program** run behind one address?
---
One order: the lock lets the second call in only when the first has saved its key. With two programs there are two locks and two maps, so there may be two orders. The key has to live where both can see it, in a database, with a unique constraint.
:::

::: exercise Filter by status
Let `GET /orders?status=new` show only orders with this status. Which file changes? And what should happen with `?status=banana`?
---
Both. The web parses the value and refuses `banana` with 400, because it is not a status we have. An empty list would hide a spelling mistake. The store gets the filter, not the web: if the web filtered a page of 20 afterwards, the client would receive pages with 3 orders, or none, although more exist.

```go plain
func (s *Store) After(id, limit int, status string) []Order {
	s.mu.Lock()
	defer s.mu.Unlock()
	page := []Order{}
	for _, o := range s.orders[min(max(id, 0), len(s.orders)):] {
		if status == "" || o.Status == status {
			page = append(page, o)
		}
		if len(page) == limit {
			break
		}
	}
	return page
}
```
:::

::: quiz Why do the handlers return an error instead of writing the error answer themselves?
- [ ] Because `http.ResponseWriter` may be used only once
- [x] Because one place then decides how every error looks
- [ ] Because Go requires each handler to return something
---
With eight handlers and eight ways to write an error, one of them will differ. Here a handler can forget nothing, and an error that nobody expected becomes a 500 without details.
:::
