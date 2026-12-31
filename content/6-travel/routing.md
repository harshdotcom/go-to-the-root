---
title: "Routing: the right handler for each request"
key: Route
lead: One server answers many kinds of questions. A table of patterns decides which handler gets which request. Since Go 1.22 the standard library can do this with methods and with gaps in the path.
hook: "At the crossing a signpost sends everyone down the right path. The sign with the most exact name wins."
roots: change
links: "maps: a routing table is a kind of map with patterns as keys; resources: how to choose good paths; middleware: work that should happen before every handler; status-codes: 404 and 405 say different things"
terms: "route = a pattern and the handler that belongs to it; ServeMux = Go's table of routes, itself a handler; wildcard = a gap in a pattern that matches any one part of a path; precedence = the rule that says which pattern wins when several fit"
docs: "Routing Enhancements for Go 1.22 | https://go.dev/blog/routing-enhancements; http.ServeMux | https://pkg.go.dev/net/http#ServeMux"
---
```scene alt="A signpost with three signs stands at a crossing. The signs say GET /tea/{id}, GET /tea and POST /tea. Tara holds a card with GET /tea/7 and walks towards the first sign."
ground(204); line(214,30,214,204,{sw:4}); const s=(y,t,f)=>{ path(`M130 ${y}H288L304 ${y+15}L288 ${y+30}H130Z`,{fill:f}); text(140,y+20,t,{mono:true,size:14,anchor:'start',free:true}); }; s(34,'GET /tea/{id}','y'); s(74,'GET /tea','w'); s(114,'POST /tea','w'); const p=person(56,202,{who:'tara',look:'r',mood:'happy',walk:true,pose:'hold',hr:[88,140]}); box(50,144,82,24,'GET /tea/7',{fill:'b',mono:true,size:12.5}); arrow([98,92],[126,58],{bend:.2})
```

::: why
A server for a shop answers hundreds of different questions. You could put one long `switch` into one handler and compare texts. Every new question would then be a change in the same place, two people would change it at once, and a small slip in the order would send requests to the wrong code. A table is better: one line for each question, and a rule that does not depend on the order of the lines.
:::

## Method and path make a pattern | the pattern | "GET /tea/{id}", handler

```go test file=main.go quiet hl=11,14,16 type
package main

import (
	"fmt"
	"net/http"
	"time"
)

func routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /tea", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "all kinds of tea")
	})
	mux.HandleFunc("GET /tea/{id}",
		func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprintln(w, "tea number", r.PathValue("id"))
		})
	mux.HandleFunc("POST /tea", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusCreated)
		fmt.Fprintln(w, "a new tea")
	})
	return mux
}

func main() {
	srv := &http.Server{
		Addr:              "127.0.0.1:8080",
		Handler:           routes(),
		ReadHeaderTimeout: 5 * time.Second,
	}
	fmt.Println(srv.ListenAndServe())
}
```

```sh run with=main.go
$ go run . &
$ curl -s http://127.0.0.1:8080/tea
$ curl -s http://127.0.0.1:8080/tea/7
$ curl -s -X POST http://127.0.0.1:8080/tea
```

`{id}` is a **wildcard**. It matches exactly one part of the path, and `r.PathValue("id")` gives it to you as text. Whether it is a number, you have to check. A `GET` pattern also answers `HEAD`, the method that asks for the headers only. A pattern without a method takes all of them.

A `ServeMux` is a `Handler` too: it gets a request and passes it on. That is why you can hand it to the server, and put other handlers [around it](@middleware).

## The more exact pattern wins | most specific | the order of the lines does not matter

`/tea/new` fits `/tea/new` and `/tea/{id}`. The one that matches **fewer** requests wins:

```go run
say := func(text string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, text, r.PathValue("id"))
	}
}
mux := http.NewServeMux()
mux.Handle("GET /tea/{id}", say("one tea:"))
mux.Handle("GET /tea/new", say("the form for a new tea"))
mux.Handle("GET /", say("everything else"))

for _, path := range []string{"/tea/new", "/tea/7", "/tea/7/leaf"} {
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
	fmt.Print(path, " -> ", rec.Body)
}
```

When two patterns overlap and neither is more exact, Go does not guess. It stops when the program starts, so you find out before any customer does:

```go panic="conflicts with pattern"
func show(w http.ResponseWriter, r *http.Request) {}

mux := http.NewServeMux()
mux.HandleFunc("GET /tea/{id}/new", show)
mux.HandleFunc("GET /tea/green/{what}", show)
```

Which one should get `/tea/green/new`? Both have a claim, so both cannot stay.

## 404 or 405 | wrong path, method | the table answers these two for you

```sh run with=main.go
$ go run . &
$ curl -si http://127.0.0.1:8080/coffee | head -1
$ curl -si -X DELETE http://127.0.0.1:8080/tea | grep -E 'HTTP|Allow'
```

404 says that nothing lives at this path. 405 says that something is there, but not for this method, and the `Allow` header lists the ones that work. You get this for free, but only if the methods stand in the patterns.

## The end of a path | {path...} and {$} | the whole rest, or nothing more

| Pattern | Matches | Does not match |
|---|---|---|
| `/files/{name}` | `/files/a.txt` | `/files/a/b.txt` |
| `/files/{path...}` | `/files/a/b.txt` | `/other` |
| `/files/` | everything below `/files/` | `/other` |
| `/files/{$}` | only `/files/` | `/files/a.txt` |
| `/` | every path that nothing else takes | |

A slash at the end means "and everything below". So `GET /` is no home page. It is the drawer for everything that is left over. If you want only the home page, write `GET /{$}`.

::: trap The home page that answers everything
With `mux.HandleFunc("/", home)`, a typing mistake like `/tae` shows the home page with status 200. Search engines save it, and a client program believes that all is well. Nobody sees a 404 that could have told them. Use `GET /{$}`.
:::

::: predict Which status does each request get?
There is one route only, `GET /tea/{id}`. The requests are `GET /tea/`, `GET /tea/7/`, and `PUT /tea/7`.
---
404, 404 and 405. A wildcard needs a part that is not empty, so `/tea/` does not fit. A slash at the end makes another path, so `/tea/7/` does not fit either. The last path fits, but the method does not.
:::

::: exercise A number, please
Write a handler for `GET /tea/{id}` that answers 404 when the id is not a number above 0. Try it with `7`, `0` and `green`.
---
```go run
mux := http.NewServeMux()
mux.HandleFunc("GET /tea/{id}", func(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id < 1 {
		http.NotFound(w, r)
		return
	}
	fmt.Fprintln(w, "tea number", id)
})

for _, id := range []string{"7", "0", "green"} {
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", "/tea/"+id, nil))
	fmt.Print(rec.Code, " ", rec.Body)
}
```

The mux matches shapes. What a value means is your part. 404 is a good answer here: there is no tea with this id.
:::

::: quiz You register GET /tea/{id} first and GET /tea/new after it. Who gets /tea/new?
- [ ] The first one, because it was registered first
- [x] GET /tea/new, because it is more exact
- [ ] Neither: the program panics at the start
---
Order plays no role. `/tea/new` matches a strict part of what `/tea/{id}` matches, so it is more specific and wins.
:::
