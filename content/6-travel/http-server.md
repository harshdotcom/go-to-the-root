---
title: "net/http: a server in one method"
key: Server
lead: The standard library does all the reading of lines for you. What is left is one method that gets a question and a place to write the answer. And a few time limits that you must not forget.
hook: "Every guest gets a waiter of their own. A slow guest keeps one waiter busy, and not the whole house."
roots: many, trust
links: "goroutines: one for each connection; mutex: shared data in handlers needs it; interfaces: Handler has a single method; graceful-shutdown: how a server says goodbye; timeouts: the same idea for every kind of waiting"
terms: "handler = something with a ServeHTTP method that answers a request; ResponseWriter = the place where a handler writes its answer; timeout = the longest time you are ready to wait"
docs: "Package net/http | https://pkg.go.dev/net/http"
---
```scene alt="Three guests sit at three tables, and each has a waiter of their own with the same cap. One guest is asleep over the menu, and the other two are being served."
const T=(x,who,mood,item)=>{ line(x-9,130,x-9,200); path(`M${x-9} 163H${x+9}V168H${x-9}Z`,{fill:'s'}); line(x+8,168,x+8,200); person(x,189,{who,look:'r',mood,sit:true,k:.64,hr:[x+22,150]}); path(`M${x+20} 152H${x+50}V157H${x+20}Z`,{fill:'s'}); line(x+35,157,x+35,200); person(x+65,200,{who:'mo',look:'l',mood:mood==='asleep'?'calm':'happy',k:.64,hr:[x+42,140]}); if(item) box(x+29,140,12,12,'',{fill:'y',r:2}); }; ground(200); T(24,'asha','happy',1); T(130,'om','asleep',0); T(236,'zoya','happy',1); text(160,60,'one waiter for each guest',{size:15})
```

::: why
Many people ask at the same moment, and some of them are slow: a phone in a tunnel, a cable in another part of the world, or someone who is slow **on purpose**. If your server took one caller after the other, the slowest would decide for all. So each caller needs their own thread of work. But then each caller also costs you something for as long as they stay. So you need a limit for how long that may be.
:::

## One method | Handler | gets a request, writes an answer

Everything in `net/http` turns around this small interface:

```go plain
type Handler interface {
	ServeHTTP(ResponseWriter, *Request)
}
```

`*Request` is the question, already read and sorted. `ResponseWriter` is a [Writer](@streams) with headers. Most handlers are functions, and `http.HandlerFunc` gives a function that method.

```go test file=main.go quiet type
package main

import (
	"fmt"
	"net/http"
	"time"
)

func tea(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintf(w, "%s: here is your tea\n", r.URL.Path)
}

func slow(w http.ResponseWriter, r *http.Request) {
	time.Sleep(time.Second)
	fmt.Fprintln(w, "sorry for the wait")
}

func main() {
	http.HandleFunc("/tea", tea)
	http.HandleFunc("/slow", slow)
	fmt.Println(http.ListenAndServe("127.0.0.1:8080", nil))
}
```

```sh run with=main.go vary
$ go run . &
$ curl -si http://127.0.0.1:8080/tea
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/milk
```

You did not write a status, a date or a length. The server added them. `ListenAndServe` waits for ever and returns only when something went wrong, so always look at its error.

## A goroutine for each connection | in parallel | slow callers do not hold up others

```sh run with=main.go vary
$ go run . &
$ url=http://127.0.0.1:8080/slow
$ time (curl -s $url & curl -s $url & wait)
```

Two callers, each needs a second, and both are done after about one. For every connection the server starts a [goroutine](@goroutines), and with [HTTP/2](@http-versions) for every request. This is why Go handlers can be written so plainly: they may wait, and nobody else notices.

The other side of the coin: your handler runs many times **at once**. Whatever two calls share needs a lock.

```go run race hl=7,8
type visits struct {
	mu sync.Mutex
	n  int
}

func (v *visits) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.n++
	fmt.Fprintln(w, "visitor", v.n)
}

v := &visits{}
var wg sync.WaitGroup
for range 100 {
	wg.Go(func() {
		r := httptest.NewRequest("GET", "/", nil)
		v.ServeHTTP(httptest.NewRecorder(), r)
	})
}
wg.Wait()
fmt.Println(v.n)
```

`httptest.NewRequest` makes a request without any network, and the recorder catches the answer. You will use both from now on.

If a handler [panics](@panic), the server catches it, logs it and ends this one connection (with HTTP/2, only this one request). The others go on. That is a net, not a plan.

## Set the time limits | server timeouts | without them, strangers hold you for ever

`http.ListenAndServe` has **no** time limits at all. A caller who sends half a request and then stays silent keeps a goroutine and a connection for as long as they like. Many of them together can bring a server down, and it costs them almost nothing. Here is such a caller, and a server with a limit of half a second:

```go run vary hl=3
srv := &http.Server{
	Addr:              "127.0.0.1:8080",
	ReadHeaderTimeout: 500 * time.Millisecond,
	ReadTimeout:       5 * time.Second,
	WriteTimeout:      10 * time.Second,
	IdleTimeout:       time.Minute,
}
go srv.ListenAndServe()
time.Sleep(100 * time.Millisecond)

conn, err := net.Dial("tcp", srv.Addr)
if err != nil {
	fmt.Println(err)
	return
}
fmt.Fprint(conn, "GET / HTTP/1.1\r\nHost: x\r\n") // no empty line
start := time.Now()
_, err = io.ReadAll(conn)
fmt.Println("server hung up after", time.Since(start), err)
```

| Field | The longest time for |
|---|---|
| `ReadHeaderTimeout` | reading the headers |
| `ReadTimeout` | reading the whole request, body included |
| `WriteTimeout` | writing the answer, counted from the end of the request's headers |
| `IdleTimeout` | waiting for the next request on an open connection |

So write your own `http.Server` in every program that others can reach. The numbers depend on your handlers: whoever takes large uploads needs more than five seconds to read.

::: trap Going on after the answer
`http.Error` writes an error, but it does not end your function. Without a `return` the handler carries on:

```go run hl=4
func handler(w http.ResponseWriter, r *http.Request) {
	if r.FormValue("name") == "" {
		http.Error(w, "name is missing", http.StatusBadRequest)
		// return is missing here
	}
	fmt.Fprintln(w, "saved")
}

rec := httptest.NewRecorder()
handler(rec, httptest.NewRequest("POST", "/", nil))
fmt.Print(rec.Code, " ", rec.Body)
```

The client reads "name is missing" and "saved" in one answer, and only one of them is true.
:::

::: predict Is this handler safe?
```go plain
var last string // the last name we greeted

func greet(w http.ResponseWriter, r *http.Request) {
	last = r.FormValue("name")
	fmt.Fprintln(w, "hello,", last)
}
```
---
No. Two requests run at the same time and share `last`. Asha can be greeted as Ravi, because his request wrote in between. It is a [data race](@data-races) as well. Here a local variable is all you need: what belongs to one request should live in that request.
:::

::: exercise A handler with a setting
Write a type `Greeter` with a field `Word` that is a `Handler` and answers with the word and the path, like `namaste, /asha`. Try it with a recorder.
---
```go run
type Greeter struct {
	Word string
}

func (g Greeter) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintf(w, "%s, %s\n", g.Word, r.URL.Path)
}

rec := httptest.NewRecorder()
Greeter{"namaste"}.ServeHTTP(rec, httptest.NewRequest("GET", "/asha", nil))
fmt.Print(rec.Body)
```

A struct is a good home for what a handler needs, such as a word, a logger or a database. Nothing global is necessary.
:::

::: quiz One request needs ten seconds. What do the other callers notice?
- [ ] They wait ten seconds as well
- [ ] They get an error
- [x] Nothing, unless they need something that the slow one is holding
---
Each connection has its own goroutine. They get in each other's way only at shared things: a lock, a database connection, a processor that is fully busy.
:::
