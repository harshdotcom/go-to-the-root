---
title: "Safe, idempotent, cacheable: what a method promises"
key: Methods
lead: "GET, PUT, POST and DELETE are more than names. Each makes promises, and browsers, search engines and proxies you never meet act on them."
hook: "Press the lift button once or five times: one lift comes. That is why nobody is afraid to press it again."
roots: failure, trust
links: "resources: the nouns that these verbs work on; idempotency: how to make a POST repeatable; http-client: Go repeats a request by itself only when the method allows it; caching: what may be kept, and for how long"
terms: "safe method = a method that only asks to look, not to change; idempotent method = a method that may be repeated with the same effect as once; cacheable = an answer that may be kept and used again; crawler = a program that follows every link it finds"
docs: "HTTP method registry | https://www.iana.org/assignments/http-methods/http-methods.xhtml; The HTTP QUERY Method, RFC 10008 | https://www.rfc-editor.org/rfc/rfc10008.html; Common Method Properties, RFC 9110 | https://www.rfc-editor.org/rfc/rfc9110.html#name-common-method-properties"
---
```scene alt="Ravi presses a lift button again and again. The button is lit once, and one lift is on its way."
ground(204); person(80,202,{who:'ravi',look:'r',mood:'worried',hr:[118,112]}); box(120,88,26,46,'',{fill:'w'}); ring(133,111,8,8,{fill:'y'}); line(150,98,157,93); line(152,111,160,111); line(150,124,157,129); text(72,46,'click click click',{size:14,c:'soft'}); box(196,40,96,164,'',{fill:'w',r:2}); line(244,40,244,204); box(214,10,60,24,'3',{fill:'p',mono:true,size:14}); path('M212 104L220 116L228 104',{c:'g',sw:3}); path('M260 104L268 116L276 104',{c:'g',sw:3}); path('M170 40V204',{c:'dim',dash:true}); text(244,224,'one lift comes',{size:14})
```

::: why
Between a client and your server stand programs that neither of you wrote: browsers that load a page early, crawlers that follow links, proxies that store answers, libraries that repeat a request when the cable was cut. None of them can read your code. All they see is the method. If the method lies about what your handler does, they do harm with the best intentions.
:::

## Safe: it only looks | safe | GET asks to read, never to change

A **safe** method asks to read. GET and HEAD are safe, so a program may send them without asking a person first. Here is a server that did not know this, and a visitor that follows every link:

```go run hl=6
orders := map[string]bool{"1": true, "2": true, "3": true}
remove := func(w http.ResponseWriter, r *http.Request) {
	delete(orders, r.PathValue("id"))
}
mux := http.NewServeMux()
mux.HandleFunc("GET /orders/{id}/delete", remove)

page := []string{"/orders/1/delete", "/orders/2/delete", "/orders/3/delete"}
for _, link := range page { // a crawler collects links and opens them
	r := httptest.NewRequest("GET", link, nil)
	mux.ServeHTTP(httptest.NewRecorder(), r)
}
fmt.Println("orders left:", len(orders))
```

The crawler did nothing wrong. Writing a line to your log, or counting visits, is allowed in a GET: the client did not ask for it and does not have to answer for it. Changing an order is not.

## Idempotent: again is the same | idempotent | PUT and DELETE may be repeated

PUT says "make it **this**". POST says "take this and **do** something with it", which often means "add".

```go run type
type Cart struct{ apples int }

func (c *Cart) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	n, _ := strconv.Atoi(r.FormValue("n"))
	switch r.Method {
	case "PUT":
		c.apples = n
	case "POST":
		c.apples += n
	case "DELETE":
		c.apples = 0
	}
}

for _, method := range []string{"PUT", "POST", "DELETE"} {
	cart := &Cart{apples: 1}
	for range 2 { // the first answer got lost, so ask again
		r := httptest.NewRequest(method, "/cart/apples?n=3", nil)
		cart.ServeHTTP(httptest.NewRecorder(), r)
		fmt.Print(method, " -> ", cart.apples, "   ")
	}
	fmt.Println()
}
```

After a lost answer, a client may repeat PUT and DELETE without a thought. A POST needs a [key](@idempotency) first. What counts is the effect on the server, not the answer: the first DELETE may say 204 and the second 404, and DELETE is still idempotent, because the thing is gone both times.

## Cacheable: keep the answer | cacheable | an answer to GET may be reused

If looking changes nothing, then the answer from ten seconds ago may still be good. A cache, in the browser or on the way, may keep it, and the server says for how long:

```http
HTTP/1.1 200 OK
Content-Type: application/json
Cache-Control: max-age=60

{"id": 31, "title": "Rivers"}
```

For 60 seconds a cache may give this answer without asking you. For things that belong to one person, say `Cache-Control: private` or `no-store`. How to live with old copies is a [later lesson](@stale-caches).

## The whole table | the table | GET all, PUT DELETE repeat, POST none

| Method | Safe | Idempotent | Typical use |
|---|---|---|---|
| GET, HEAD | yes | yes | read |
| PUT | no | yes | replace the whole thing |
| DELETE | no | yes | remove it |
| PATCH | no | no | change a part |
| POST | no | no | create, or anything else |
| QUERY | yes | yes | a search too big for an address |

Every safe method is also idempotent: looking twice is still looking. QUERY is new, from June 2026 (RFC 10008): like GET, but the question stands in the body. Many tools do not know it yet, so test before you depend on it. Go's `ServeMux` accepts it as it accepts any method name.

::: trap The table is a promise, not a guard
Nothing in Go or HTTP checks it. `mux.HandleFunc("GET /clear", clear)` compiles, and it clears. The method is only a name in a string. Keeping its promise is your work.
:::

::: predict Is this PATCH idempotent?
`PATCH /account/4` with the body `{"add": 10}`, and `PATCH /account/4` with the body `{"name": "Asha"}`. Which of them may be sent twice?
---
The second one: setting a name twice leaves the same name. The first adds 10 each time. That is why the table says "no" for PATCH: the method alone does not tell, it depends on what the body means. If you can, design a PATCH that sets values.
:::

::: exercise Turn a toggle into a promise
A client sends `POST /lamp/toggle`. When the answer is lost and it asks again, the lamp is off instead of on. Design a request that can be repeated, and write the handler.
---
```go run
on := false
mux := http.NewServeMux()
mux.HandleFunc("PUT /lamp", func(w http.ResponseWriter, r *http.Request) {
	on = r.FormValue("on") == "true"
	fmt.Fprintln(w, "lamp on:", on)
})

for range 2 {
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("PUT", "/lamp?on=true", nil))
	fmt.Print(w.Body)
}
```

Send the state you **want**, not the change. This one idea makes many requests repeatable.
:::

::: quiz The connection breaks after your program sent a DELETE. No answer came. What may the program do?
- [ ] Nothing: it must ask a person, because something was deleted
- [ ] It must send a GET first, because DELETE is not safe
- [x] Send the same DELETE again
---
DELETE is not safe, it does change something. But it is idempotent: whether the first one arrived or not, after the second one the thing is gone. A 404 now is also good news.
:::
