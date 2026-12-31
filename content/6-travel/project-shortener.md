---
title: "Project: a link shortener"
key: Shortener
lead: You build a complete small service. Send it a long address and get a short one, and whoever opens the short one is sent on. Everything from this branch works together, in little more than a hundred lines.
hook: "The long address stays on the hook. You carry only a small ticket, and the ticket leads you back to it."
roots: truth, trust
links: "maps: code to address, that is the whole memory; mutex: many requests, one map; fakes: the tests need no network; why-databases: a restart forgets every link, and this is the cure; status-codes: 201, 302, 400 and 404 at work"
terms: "redirect = an answer that says look over there, with the new address in the Location header; end-to-end test = a test that goes through the whole program from the outside"
docs: "Package net/http/httptest | https://pkg.go.dev/net/http/httptest; http.Redirect | https://pkg.go.dev/net/http#Redirect; Redirections in HTTP | https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Redirections"
---
```scene alt="Mo hands Ravi a tiny ticket with the letters k7. Behind Mo a very long rolled-up address hangs on a hook that is also marked k7."
ground(204); person(60,202,{who:'ravi',look:'r',mood:'happy',pose:'give',say:'So short!',sx:60}); box(84,120,36,26,'k7',{fill:'y',mono:true,size:15}); person(166,202,{who:'mo',look:'l',mood:'happy',pose:'give',hr:[126,134]}); line(204,40,310,40); path('M258 40V52'); box(240,52,36,24,'k7',{fill:'y',mono:true,size:14}); path('M212 80H304V188C304 200 290 200 290 190V186H198V190C198 200 212 200 212 188Z',{fill:'w'}); text(258,100,'https://shop',{mono:true,size:12}); text(258,117,'.example/tea',{mono:true,size:12}); text(258,134,'/green/from-',{mono:true,size:12}); text(258,151,'assam?size=2',{mono:true,size:12}); text(258,168,'50g&from=...',{mono:true,size:12})
```

::: why
A long address is hard to read out and hard to print. A short one needs somebody who remembers what it stands for, and who is there day and night to say so. That is a [backend](@what-is-a-backend) in its smallest form: one shared table, one question that writes and one that reads. Because everybody can write into it, you must also look at what they write.
:::

## A map with a lock is the memory | the store | save gives a code, find gives the address

```go test file=store.go quiet hl=23,24
package main

import (
	"crypto/rand"
	"strings"
	"sync"
)

type store struct {
	mu    sync.Mutex
	links map[string]string // code to long address
}

func newStore() *store {
	return &store{links: map[string]string{}}
}

func (s *store) save(long string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	for {
		code := strings.ToLower(rand.Text()[:7])
		if _, taken := s.links[code]; !taken {
			s.links[code] = long
			return code
		}
	}
}

func (s *store) find(code string) (string, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	long, ok := s.links[code]
	return long, ok
}
```

`rand.Text` from `crypto/rand` gives random letters and digits out of 32. Seven of them make more than 34 billion codes, so nobody finds other people's links by counting up. Two links can still get the same code by chance, so `save` looks first. The check and the write happen under **one** lock. With two, another request could slip in between.

## Two routes | POST, then GET | make a link, follow a link

```go test file=server.go with=store.go quiet type hl=16,17,27-31,46
package main

import (
	"encoding/json"
	"net/http"
	"net/url"
)

type server struct {
	store *store
	base  string // what stands in front of a code
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /links", s.create)
	mux.HandleFunc("GET /{code}", s.follow)
	return mux
}

func (s *server) create(w http.ResponseWriter, r *http.Request) {
	var in struct {
		URL string `json:"url"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
	err := json.NewDecoder(r.Body).Decode(&in)
	u, perr := url.Parse(in.URL)
	if err != nil || perr != nil || u.Host == "" ||
		(u.Scheme != "http" && u.Scheme != "https") {
		http.Error(w, "send a full http or https url", http.StatusBadRequest)
		return
	}
	short := s.base + "/" + s.store.save(u.String())
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Location", short)
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"short": short})
}

func (s *server) follow(w http.ResponseWriter, r *http.Request) {
	long, ok := s.store.find(r.PathValue("code"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	http.Redirect(w, r, long, http.StatusFound)
}
```

A struct holds what the handlers need, and its methods are the handlers. The check of the scheme is no decoration. `javascript:...` is a valid URL too, and a service that hands it on helps an attacker.

`http.Redirect` answers with status 302 and a `Location` header, and the browser goes there by itself. Why not 301, "moved for ever"? Browsers may remember a 301 for a long time and stop asking. Then you can never change or count that link again.

## Test it without a network | httptest | a request in, the recorder shows the answer

```go test file=server_test.go with=store.go,server.go args="-race"
package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func call(s *store, method, path, body string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	srv := &server{store: s}
	srv.routes().ServeHTTP(rec, req)
	return rec
}

func TestSaveAndFollow(t *testing.T) {
	s, long := newStore(), "https://shop.example/tea?size=250"
	made := call(s, "POST", "/links", `{"url": "`+long+`"}`)
	if made.Code != 201 {
		t.Fatalf("POST = %d, want 201: %s", made.Code, made.Body)
	}
	got := call(s, "GET", made.Header().Get("Location"), "")
	if got.Code != 302 || got.Header().Get("Location") != long {
		t.Errorf("GET = %d to %q, want 302 to %q",
			got.Code, got.Header().Get("Location"), long)
	}
}

func TestRefuse(t *testing.T) {
	for body, want := range map[string]int{
		`{"url": "javascript:alert(1)"}`: 400,
		`{"url": "/tea"}`:                400,
		`{"url": `:                       400,
		`{"url": "` + strings.Repeat("x", 9000) + `"}`: 400,
	} {
		if rec := call(newStore(), "POST", "/links", body); rec.Code != want {
			t.Errorf("%.40s = %d, want %d", body, rec.Code, want)
		}
	}
	if rec := call(newStore(), "GET", "/nothere", ""); rec.Code != 404 {
		t.Errorf("unknown code = %d, want 404", rec.Code)
	}
}
```

Every test gets a fresh store, so none can disturb another. The first test goes the whole way, there and back, as a client would.

## Start it and use it | the real run | curl plays the browser

```go test file=main.go with=store.go,server.go quiet
package main

import (
	"log/slog"
	"net/http"
	"os"
	"time"
)

func main() {
	addr := "127.0.0.1:8080"
	app := &server{store: newStore(), base: "http://" + addr}
	srv := &http.Server{
		Addr:              addr,
		Handler:           app.routes(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       time.Minute,
	}
	slog.Info("listening", "addr", addr)
	if err := srv.ListenAndServe(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}
```

```sh run with=store.go,server.go,main.go vary
$ go run . 2>/dev/null &
$ curl -s -d '{"url": "http://127.0.0.1:8080/links?x=1"}' \
    http://127.0.0.1:8080/links | tee made.json
$ short=$(cut -d'"' -f4 made.json)
$ curl -si $short | grep -E 'HTTP|Location'
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/nothere
```

Count what is at work here: a port, a TCP connection, a text with a plan, a table of routes, a goroutine for each caller, a lock, time limits, a size limit. You have built every one of them, or looked inside.

::: trap A link that hides where it goes
Shorten a short link, and the short link of that again, and a browser has to walk the whole chain. Let the last page send people back to the first link, and they walk in a circle. More serious: your service hides where a link goes, and people use such services to lead others to bad places. A real one refuses its own address, keeps a list of bad ones, and lets people see the target first.
:::

::: predict You stop the program and start it again. What does an old short link answer?
---
404. The map lived in memory, and memory ends with the program. All tests are green, and still every link in the world that points to you is dead. A service that promises "we remember" needs a place that stays. That is the [branch after the next](@why-databases).
:::

::: exercise Count the visits
Add `visits map[string]int` to the store. `find` counts, and a method `count(code)` tells the number. Then add the route `GET /{code}/visits` in your own copy.
---
```go run race
type store struct {
	mu     sync.Mutex
	links  map[string]string
	visits map[string]int
}

func (s *store) find(code string) (string, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	long, ok := s.links[code]
	if ok {
		s.visits[code]++
	}
	return long, ok
}

func (s *store) count(code string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.visits[code]
}

s := &store{
	links:  map[string]string{"k7": "https://shop.example/"},
	visits: map[string]int{},
}
var wg sync.WaitGroup
for range 50 {
	wg.Go(func() { s.find("k7") })
}
wg.Wait()
s.find("unknown")
fmt.Println(s.count("k7"), s.count("unknown"))
```

Unknown codes are not counted. Otherwise a stranger could fill your memory by asking for random codes.
:::

::: quiz Why does the shortener answer with 302 and not with 301?
- [ ] 301 is an error
- [ ] 302 is faster
- [x] A browser may keep a 301 and never ask us again
---
301 says "for ever". That is right when a page has moved for good. A shortener wants to be asked each time, so that it can change, count or switch off a link.
:::
