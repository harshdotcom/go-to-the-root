---
title: "Requests and answers: what goes in, what comes out"
key: Body
lead: A handler reads three places and writes three things. The order of writing matters, the body can be read only once, and its size is chosen by a stranger.
hook: "A parcel goes out in this order: the label, the stamp, the box. Once the box is on the belt, nobody can change the label."
roots: trust, bytes
links: "streams: the body is a Reader, and it runs out; json: turns bodies into structs and back; validation: well-formed is not yet right; error-answers: one shape for everything that goes wrong; injection: what a stranger's text can do further inside"
terms: "query = the part of a URL behind the question mark, with names and values; request body = the contents that the client sends along; content type = the header that says what kind of data the body is"
docs: "http.ResponseWriter | https://pkg.go.dev/net/http#ResponseWriter; http.MaxBytesReader | https://pkg.go.dev/net/http#MaxBytesReader"
---
```scene alt="A belt carries three things to the right: a label, a stamp with 201, and a box. Dev runs after the label with a pen, but it is already leaving."
belt(96,170,214); line(110,183,110,204); line(296,183,296,204); ground(204); path('M262 146H296L306 157L296 168H262Z',{fill:'w'}); dot(300,157,1.8); text(280,161,'label',{size:12.5,free:true}); box(206,142,42,26,'201',{fill:'y',mono:true,size:14}); box(116,118,76,50,'{ ... }',{fill:'s',mono:true,size:15}); text(284,132,'1',{size:15}); text(227,132,'2',{size:15}); text(154,108,'3',{size:15}); person(46,202,{who:'dev',look:'r',mood:'worried',run:true,pose:'stop',say:'Wait, the label!',sx:80})
```

::: why
A network sends bytes in order, and what has left cannot be called back. An HTTP answer starts with the status and the headers. So as soon as the first byte of the body is on its way, those two are decided. On the way in, the same fact looks different: the body reaches you piece by piece, passes once, and its length was chosen by someone you do not know. Good handlers respect both.
:::

## Three places to look | what comes in | the URL, the headers, the body

```go run type
r := httptest.NewRequest("POST", "/tea/7?sort=price&page=2&page=3",
	strings.NewReader("two cups, please"))
r.Header.Set("Accept-Language", "de")

q := r.URL.Query()
fmt.Println(q.Get("sort"), q["page"], q.Has("limit"))
fmt.Println(r.Method, r.URL.Path, r.Header.Get("accept-language"))

first, _ := io.ReadAll(r.Body)
second, _ := io.ReadAll(r.Body)
fmt.Printf("%q\n%q\n", first, second)
```

The **query** behind the `?` holds small wishes: how to sort, which page. All values are text, and a name may come more than once. Headers are notes about the request, and `Get` does not care about capital letters. The **body** holds the contents. It is a [stream](@streams), so the second reading finds nothing. If two parts of your program need it, read it once and pass the bytes on.

## Put a limit on the body | MaxBytesReader | a stranger decides the size, unless you do

`io.ReadAll(r.Body)` keeps reading as long as somebody sends. With one line you decide how much is enough:

```go run hl=2
func save(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 20)
	b, err := io.ReadAll(r.Body)
	if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
		http.Error(w, "at most 20 bytes", http.StatusRequestEntityTooLarge)
		return
	}
	if err != nil {
		http.Error(w, "could not read the body", http.StatusBadRequest)
		return
	}
	fmt.Fprintln(w, "saved", len(b), "bytes")
}

for _, body := range []string{"green tea", strings.Repeat("x", 1_000_000)} {
	rec := httptest.NewRecorder()
	save(rec, httptest.NewRequest("POST", "/", strings.NewReader(body)))
	fmt.Print(rec.Code, " ", rec.Body)
}
```

For JSON, one megabyte is generous. Choose the number yourself, for each kind of request. `MaxBytesReader` also tells the server to close the connection, so that the rest need not be read.

## Header, status, body: in this order | the order | after the first Write it is too late

```go test file=main.go quiet hl=12-14
package main

import (
	"fmt"
	"net/http"
	"time"
)

func routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /right",
		func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			fmt.Fprintln(w, `{"id": 7}`)
		})
	mux.HandleFunc("GET /late",
		func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprintln(w, `{"id": 7}`)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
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

```sh run with=main.go vary
$ go run . &
$ curl -si http://127.0.0.1:8080/right | grep -E 'HTTP|Type'
$ curl -si http://127.0.0.1:8080/late | grep -E 'HTTP|Type'
```

In `/late` the first `Write` sent the status 200 and a guessed content type. What came afterwards was ignored, and the server wrote a complaint into its log. The client heard "200", which is not what you meant.

## JSON in, JSON out | decode, encode | limit, decode, check, then answer

Put together, a handler that makes something looks like this:

```go run hl=12,14,19
type Tea struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Cents int    `json:"cents"`
}

func create(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name  string `json:"name"`
		Cents int    `json:"cents"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(&in); err != nil {
		http.Error(w, "send a name and a price", http.StatusBadRequest)
		return
	}
	if in.Name == "" || in.Cents <= 0 {
		http.Error(w, "name or price is missing", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(Tea{ID: 7, Name: in.Name, Cents: in.Cents})
}

for _, body := range []string{
	`{"name": "green", "cents": 350}`,
	`{"id": 1, "name": "x"}`,
	`{"name": ""}`,
} {
	rec := httptest.NewRecorder()
	create(rec, httptest.NewRequest("POST", "/tea", strings.NewReader(body)))
	fmt.Print(rec.Code, " ", rec.Body)
}
```

The type for the input has only the fields that a client **may** set. If you decode into `Tea`, a caller could choose their own `id`. `NewDecoder` reads directly from the stream. With [json/v2](@json) you write `json.UnmarshalRead(r.Body, &in)` and `json.MarshalWrite(w, out)`.

::: trap Sending your own error text to strangers
`http.Error(w, err.Error(), 500)` is quick to write, and one day it tells a stranger the name of your database, a path on your disk or a piece of a query. Write the full error into the [log](@logging), and give the client a sentence that was made for them.
:::

::: predict Which status does the client get?
```go run
func handler(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, "")
	w.WriteHeader(http.StatusTeapot)
}

rec := httptest.NewRecorder()
handler(rec, httptest.NewRequest("GET", "/", nil))
fmt.Println(rec.Code)
```
---
200. Even an empty `Write` counts as the start of the body. Then the status is fixed, and the 418 comes too late.
:::

::: exercise Page and size
Write `page(r *http.Request) (int, error)`. It reads `?page=` from the query, uses 1 when it is missing, and returns an error for anything that is not a whole number from 1 on.
---
```go run
func page(r *http.Request) (int, error) {
	text := r.URL.Query().Get("page")
	if text == "" {
		return 1, nil
	}
	n, err := strconv.Atoi(text)
	if err != nil || n < 1 {
		return 0, fmt.Errorf("page must be a number from 1 on, not %q", text)
	}
	return n, nil
}

for _, url := range []string{"/tea", "/tea?page=3", "/tea?page=-1"} {
	fmt.Println(page(httptest.NewRequest("GET", url, nil)))
}
```

`%q` puts quotes around the stranger's text and makes odd characters visible.
:::

::: quiz In which order does the code of a handler write an answer?
- [ ] Body, status, headers
- [ ] Status, headers, body
- [x] Headers, status, body
---
`WriteHeader` sends the status line and all headers that are set by then. So set them before, although the status line is the first one on the wire. The first `Write` of the body calls it for you with 200, if you have not done it yourself.
:::
