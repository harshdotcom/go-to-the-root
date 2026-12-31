---
title: "Middleware: the skins around a handler"
key: Middleware
lead: Every request needs a log line, an id and a safety net. Write each of them once, as a function that takes a handler and gives back a handler, and wrap them around all your work.
hook: "Like an onion: the way in goes through every skin, and the way out goes through the same skins in reverse."
roots: change, failure
links: "closures: a middleware is a function that remembers the next one; embedding: how to wrap a writer and keep most of its methods; panic: what recover can and cannot catch; metrics-traces: more things to measure at the same place"
terms: "middleware = a function that wraps a handler to do something before or after it; chain = several middlewares around one handler"
docs: "http.Handler | https://pkg.go.dev/net/http#Handler; http.ResponseController | https://pkg.go.dev/net/http#ResponseController"
---
```scene alt="A big onion cut in half, with three skins named id, log and recover, and the handler in the middle. An arrow goes in from the left and out again. Kabir looks at it."
ground(204); ring(118,118,108,84,{fill:'w'}); ring(118,122,84,62,{fill:'y'}); ring(118,126,58,40,{fill:'w'}); path('M118 34Q112 18 120 8',{}); path('M118 34Q124 22 130 14',{}); text(118,54,'id',{size:14}); text(118,79,'log',{size:14}); text(118,103,'recover',{size:14}); box(84,114,68,28,'handler',{fill:'b',size:13.5}); arrow([4,146],[90,146],{c:'g',bend:-.1}); arrow([90,158],[8,172],{c:'r',bend:-.1}); person(272,202,{who:'kabir',look:'l',pose:'point',mood:'happy'})
```

::: why
A server with thirty handlers needs thirty log lines, thirty checks and thirty safety nets. Copy them, and the thirty-first handler will be the one without. The jobs are the same because they do not belong to one address: they belong to **every request**. So they should stand in one place, around the handlers and not in them, and a handler should not even know about them.
:::

## A handler goes in, a handler comes out | wrap | handler in, handler out

```go run type
func logged(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Println("in: ", r.Method, r.URL.Path)
		next.ServeHTTP(w, r)
		fmt.Println("out:", r.Method, r.URL.Path)
	})
}

hello := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
	fmt.Println("     saying hello")
})
h := logged(hello)
h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/hello", nil))
```

`logged` is a [closure](@closures): the function it returns remembers `next`. Code before `next.ServeHTTP` runs on the way in, code after it on the way out. Without that call, the request goes no further, and that is how a guard sends strangers home. Because the result is a handler again, you can wrap it again.

## The first is outside | order | outer skin: first in, last out

```go run hl=14-16
type Middleware func(http.Handler) http.Handler

func say(name string) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			fmt.Print(name, " > ")
			next.ServeHTTP(w, r)
			fmt.Print(" < ", name)
		})
	}
}

func chain(h http.Handler, ms ...Middleware) http.Handler {
	for _, m := range slices.Backward(ms) {
		h = m(h)
	}
	return h
}

work := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
	fmt.Print("[work]")
})
h := chain(work, say("id"), say("log"), say("recover"))
h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/", nil))
```

`chain` starts from the last one, so that the list reads in the order in which a request meets it. The order is a decision. The id comes first, because all the others want to write it down. The check of who is asking comes before anything expensive.

## Remember the status | capture | wrap the writer, note the code

A `ResponseWriter` cannot tell you what status was sent. So hand the handler a writer of your own, which notes it on the way:

```go run hl=6-9,11
type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func logged(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sw := &statusWriter{ResponseWriter: w, status: 200}
		next.ServeHTTP(sw, r)
		fmt.Println(r.Method, r.URL.Path, sw.status)
	})
}

mux := http.NewServeMux()
mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, "hello")
})
mux.HandleFunc("POST /orders", func(w http.ResponseWriter, r *http.Request) {
	w.WriteHeader(http.StatusCreated)
})
h := logged(mux)
for _, r := range []*http.Request{
	httptest.NewRequest("GET", "/", nil),
	httptest.NewRequest("POST", "/orders", nil),
} {
	h.ServeHTTP(httptest.NewRecorder(), r)
}
```

The [embedded](@embedding) writer supplies `Header` and `Write`. The start value 200 is right, because a handler that never calls `WriteHeader` sends 200. `Unwrap` lets `http.ResponseController` find the real writer behind yours. Without it, things like flushing a stream stop working.

## One panic, one 500 | catch | recover, answer 500, live on

When a handler panics, `net/http` catches it, so the other requests go on. But the client gets no answer at all, only a closed connection. A middleware can do better:

```go run
func recovered(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			v := recover()
			if v == nil {
				return
			}
			if v == http.ErrAbortHandler {
				panic(v) // somebody wants the connection closed
			}
			fmt.Println("log: panic:", v)
			http.Error(w, "something broke on our side", 500)
		}()
		next.ServeHTTP(w, r)
	})
}

broken := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
	var prices map[string]int
	prices["book"] = 3
})
w := httptest.NewRecorder()
recovered(broken).ServeHTTP(w, httptest.NewRequest("GET", "/", nil))
fmt.Print("client: ", w.Code, " ", w.Body)
```

If the handler had already begun to write, the 500 comes [too late](@status-codes): the status line is gone. And `recover` works only in its own goroutine. A panic in a goroutine that your handler started still ends the whole program.

::: trap The safety net on the wrong side
Here `recovered` is outside and `logged` is inside.

```go run
func recovered(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if recover() != nil {
				w.WriteHeader(500)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func logged(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(w, r)
		fmt.Println("log:", r.URL.Path)
	})
}

func bug(w http.ResponseWriter, r *http.Request) { panic("bug") }

broken := http.HandlerFunc(bug)
for name, h := range map[string]http.Handler{
	"/recover-outside": recovered(logged(broken)),
	"/log-outside":     logged(recovered(broken)),
} {
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", name, nil))
}
```

Two requests failed and only one is in the log. The panic flew past the log line of the first. The request you most want to see is missing. Put the log outside, or write its line in a `defer`.
:::

::: predict What does the client get?
```go run
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") == "" {
			http.Error(w, "who are you?", 401)
		}
		next.ServeHTTP(w, r)
	})
}

secret := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintln(w, "the secret is 42")
})
w := httptest.NewRecorder()
guard(secret).ServeHTTP(w, httptest.NewRequest("GET", "/", nil))
fmt.Print(w.Code, " ", w.Body)
```
---
A 401, and the secret. A `return` is missing after `http.Error`, so the request goes on to the handler. Sending an answer does not end a function. This mistake is worth a test in every guard you write. (A complete guard also sends the [`WWW-Authenticate`](@status-codes) header with its 401.)
:::

::: exercise An id for every request
Write a middleware that takes the id from the header `X-Request-Id`, or makes a new one with `uuid.New()`, puts it into the answer's header, and into the [context](@context) for the handlers. Show that the handler can read it.
---
```go run
type idKey struct{}

func withID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get("X-Request-Id")
		if id == "" || len(id) > 64 {
			id = uuid.New().String()
		}
		w.Header().Set("X-Request-Id", id)
		ctx := context.WithValue(r.Context(), idKey{}, id)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

h := withID(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
	fmt.Println("handler sees", r.Context().Value(idKey{}))
}))
r := httptest.NewRequest("GET", "/", nil)
r.Header.Set("X-Request-Id", "a1")
w := httptest.NewRecorder()
h.ServeHTTP(w, r)
fmt.Println("client sees", w.Header().Get("X-Request-Id"))
```

`X-Request-Id` is a common habit, not a standard. The limit of 64 is there because the header comes from a stranger, and it goes into your logs.
:::

::: quiz You write `chain(h, withID, logged, guard)`. A request without a login is sent home by `guard`. Is it logged?
- [x] Yes, because `logged` is outside `guard` and sees the answer on the way out
- [ ] No, because the handler never ran
- [ ] Only if `guard` calls the log itself
---
The request passes `withID` and `logged` first. `guard` answers and returns, and the way out leads back through `logged`. That is what you want: refused visits are worth a line.
:::
