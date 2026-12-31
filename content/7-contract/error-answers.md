---
title: "Error answers: helpful outside, honest inside"
key: Errors out
lead: An error answer has two readers. The client needs to know what to do. You need to know what broke. Give each their own words, and one number that joins them.
hook: "The note on your door says what happened and which number to call with. The details stay in the depot, under the same number."
roots: trust, failure
links: "status-codes: the short form of the same message; wrapping-errors: the inner story that belongs in the log; logging: where the details go; middleware: the best place to handle errors for all handlers at once"
terms: "problem details = a standard JSON shape for errors, RFC 9457; request id = a value that marks one request in answers and logs; stack trace = the list of functions that were running when something broke"
docs: "Problem Details for HTTP APIs, RFC 9457 | https://www.rfc-editor.org/rfc/rfc9457.html"
---
```scene alt="Tara finds a note with the number 81 on her door. In the depot, Mo has a thick folder with the same number 81."
ground(204); door(102,204,{w:52,h:112}); paper(84,112,36,40,'81',{fill:'y',size:15}); person(42,202,{who:'tara',look:'r',pose:'read',mood:'think'}); line(158,40,158,204,{c:'dim',dash:true}); cabinet(174,94,['80',['81: van','y'],['  broke','y'],['  9:40','y'],'82'],{w:70,rh:22,size:12}); person(284,202,{who:'mo',look:'l',hr:[249,127],mood:'happy'}); text(98,30,'outside',{size:14,c:'soft'}); text(236,30,'inside',{size:14,c:'soft'})
```

::: why
When something fails, your program knows a lot: the table, the query, the file, the line. A stranger can do nothing with it, except learn how your system is built and where it is weak. But if you send only "error", an honest client is stuck, and when it writes to you, you cannot find the case. So split the message in two, and give both halves the same number.
:::

## One shape for every error | one shape | a client learns it once

A client should not need one parser for errors from your handler, another for the 404 of the router and a third for the login. RFC 9457 defines a small JSON object for this, **problem details**, with a content type of its own.

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://shop.example/problems/already-shipped",
  "title": "The order is already shipped",
  "status": 409,
  "detail": "Order 7 left on 4 January. You can return it instead."
}
```

## Five fields, all optional | five fields | type title status detail instance

- `type`: an address that names the **kind** of problem. Programs compare this one. Without it, `about:blank` is meant: nothing more than the status says.
- `title`: the kind in a few words for people. The same every time.
- `status`: the status code once more, for when the body travels alone.
- `detail`: what happened **this** time, and what the client can do.
- `instance`: an identifier of this one event.

You may add fields of your own, such as a list of wrong inputs. A client ignores the ones it does not know. It should never cut data out of `detail`: that text is for eyes, and you may improve it tomorrow.

```go run type
type Problem struct {
	Type     string `json:"type,omitempty"`
	Title    string `json:"title"`
	Status   int    `json:"status"`
	Detail   string `json:"detail,omitempty"`
	Instance string `json:"instance,omitempty"`
}

func writeProblem(w http.ResponseWriter, p Problem) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(p.Status)
	json.NewEncoder(w).Encode(p)
}

w := httptest.NewRecorder()
writeProblem(w, Problem{
	Title:  "The order is already shipped",
	Status: http.StatusConflict,
	Detail: "You can return it instead.",
})
fmt.Println(w.Code, w.Header().Get("Content-Type"))
fmt.Print(w.Body)
```

## Two readers, one number | inside, outside | details to the log, id to both

Here the database fails. The client gets a calm sentence and a number. The log gets the whole story and the same number.

```go run vary hl=5-6,9
errDB := errors.New("dial tcp 10.0.3.7:5432: connection refused")
log := slog.New(slog.NewTextHandler(os.Stdout, nil))
handler := func(w http.ResponseWriter, r *http.Request) {
	err := fmt.Errorf("load order 7: %w", errDB)
	id := uuid.New().String()
	log.Error("request failed", "id", id, "path", r.URL.Path, "err", err)
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(http.StatusInternalServerError)
	fmt.Fprintf(w, `{"title": "Our side broke", "instance": "%s"}`, id)
}

w := httptest.NewRecorder()
handler(w, httptest.NewRequest("GET", "/orders/7", nil))
fmt.Println("the client sees:", w.Body)
```

Now a customer can write "I got this number", and you find the line with one search. `uuid.New` makes an id that nobody can guess. Whether an error may be shown at all depends on who can act on it: a **4xx** should explain itself fully, a **5xx** should not explain itself to strangers.

::: trap Sending err.Error() to the client
```go run
func handler(w http.ResponseWriter, r *http.Request) {
	_, err := os.Open("/srv/shop/keys/payment-live.pem")
	if err != nil {
		http.Error(w, err.Error(), 500)
	}
}

w := httptest.NewRecorder()
handler(w, httptest.NewRequest("GET", "/pay", nil))
fmt.Print(w.Body)
```

It is the shortest line to write, and it tells a stranger where your payment key lives. RFC 9457 warns about the same thing: no stack traces and no inner details in a problem.
:::

::: predict What should a program compare?
A client wants to offer a "return it" button when an order cannot be cancelled because it has left. Which field of the problem should it look at: `title`, `detail`, `status` or `type`?
---
`type`. The status 409 may come from other conflicts as well. `title` and `detail` are sentences for people, and somebody will correct a comma or translate them. The address in `type` is part of the [contract](@resources) and stays.
:::

::: exercise From inner error to outer answer
Write `problemFor(err error) Problem`. It gives a 404 when the error is, or wraps, `ErrNotFound`, and a 500 without any inner detail for all others. Use `Problem` with the fields `Title` and `Status`.
---
```go run
package main

import (
	"errors"
	"fmt"
	"net/http"
)

var ErrNotFound = errors.New("not found")

type Problem struct {
	Title  string
	Status int
}

func problemFor(err error) Problem {
	if errors.Is(err, ErrNotFound) {
		return Problem{"There is nothing here", http.StatusNotFound}
	}
	return Problem{"Our side broke", http.StatusInternalServerError}
}

func main() {
	fmt.Println(problemFor(fmt.Errorf("order 9: %w", ErrNotFound)))
	fmt.Println(problemFor(errors.New("disk full on /dev/sda1")))
}
```

One function decides for the whole program. An error that nobody thought of becomes a 500 without details, which is the safe side.
:::

::: quiz Your server answers 500. What belongs in the body?
- [ ] The Go error text, so that the client can report it
- [ ] Nothing at all, not even a number
- [ ] The stack trace, but only for paying customers
- [x] A plain sentence and an id that also stands in the log
---
The client cannot repair your server, so the inner text helps nobody but an attacker. The id costs nothing and turns "it did not work" into one line that you can find.
:::
