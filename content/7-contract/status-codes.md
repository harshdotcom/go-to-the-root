---
title: "Status codes: who has to act next"
key: Status
lead: Three digits at the top of every answer. The first one says whose turn it is now, and programs decide by it whether to go on, to stop, or to try again.
hook: "After each shot, one question matters: on which side of the net is the ball?"
roots: distance, failure
links: "errors: inside a program an error value says what went wrong, and outside a status does; error-answers: the body that goes with a 4xx or 5xx; retries: which codes are worth another try; metrics-traces: counting 5xx tells you that you are ill"
terms: "status code = three digits that say how a request ended; 4xx = the request has to change; 5xx = the server failed to do its part"
docs: "HTTP response status codes | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status; Status Codes, RFC 9110 | https://www.rfc-editor.org/rfc/rfc9110.html#name-status-codes"
---
```scene alt="A tennis net. Zoya, the client, stands left, and Mo, the server, stands right. The ball lies on the left side: it is the client's turn."
ground(204); line(160,150,160,204,{sw:3}); for (const x of [150,170]) line(x,158,x,204,{c:'dim',sw:1.2}); for (const y of [160,174,188]) line(140,y,180,y,{c:'dim',sw:1.2}); path('M140 154H180',{sw:3}); person(56,202,{who:'zoya',look:'r',mood:'oh',pose:'shrug'}); person(264,202,{who:'mo',look:'l',pose:'point',mood:'calm',say:'404. Your turn.',sx:220}); ring(112,193,9,9,{fill:'y'}); path('M105 187Q112 193 106 200',{sw:1.4}); text(56,30,'client',{size:14,c:'soft'})
```

::: why
The program that receives your answer cannot read English, and it was written before your handler was. Still it must decide at once: use the data, tell the person, wait and repeat, or give up. HTTP gives both sides one small shared list for this decision. A client that has never heard of code 418 can still look at the first digit and do something sensible.
:::

## The first digit | whose turn | 2 nobody, 4 the client, 5 the server

- **2xx**: done. Nobody has to act.
- **3xx**: go on somewhere else, or use the copy you have.
- **4xx**: the **client** has to change something. The same request will most likely fail again. (429 is an exception: slow down, and then the same request may work.)
- **5xx**: the **server** failed. The request may be fine, and later it may work.

```go run type
func next(code int) string {
	switch code / 100 {
	case 2:
		return "go on"
	case 3:
		return "go elsewhere, or use your copy"
	case 4:
		return "change the request"
	case 5:
		return "maybe try again later"
	}
	return "wait for the real answer"
}

for _, code := range []int{201, 304, 404, 499, 503} {
	fmt.Printf("%d %-20s %s\n", code, http.StatusText(code), next(code))
}
```

499 is not in the standard, so Go has no name for it. The first digit is enough to act.

## The dozen you will use | a dozen | 200 201 204, 400 to 429, 500 503

| Code | Say it when |
|---|---|
| 200 OK | here is what you asked for |
| 201 Created | it exists now, `Location` says where |
| 202 Accepted | I will do it later |
| 204 No Content | done, nothing to show |
| 304 Not Modified | your copy is still good |
| 400 Bad Request | I cannot read this |
| 401 Unauthorized | I do not know who you are |
| 403 Forbidden | I know you, and the answer is no |
| 404 Not Found | nothing at this address |
| 409 Conflict | not in the state it is in now |
| 422 Unprocessable Content | I can read it, but it makes no sense |
| 429 Too Many Requests | slow down |
| 500 Internal Server Error | my fault, a bug |
| 503 Service Unavailable | not now, I am too busy or starting |

502 and 504 come from a machine in front of your server: it got a bad answer from you, or none in time.

## 401, 403 or 404? | who are you? | 401 who? 403 no, 404 nothing here

The name of 401 is misleading. It means that the client has not proved **who** it is, and the answer must carry a `WWW-Authenticate` header that says how to do so. 403 means: that does not help, you may not.

```go run hl=9-10
type Order struct{ owner string }

func look(user string, orders map[string]Order, id string) int {
	if user == "" {
		return http.StatusUnauthorized
	}
	o, ok := orders[id]
	if !ok || o.owner != user {
		// the same answer for "not there" and "not yours"
		return http.StatusNotFound
	}
	return http.StatusOK
}

orders := map[string]Order{"7": {owner: "asha"}}
fmt.Println(look("", orders, "7"), look("ravi", orders, "7"))
fmt.Println(look("ravi", orders, "9"), look("asha", orders, "7"))
```

Ravi may not see order 7. A 403 would give away that order 7 exists, and by trying numbers a stranger could count your orders. The standard allows 404 here. Use 403 where the existence is no secret, such as a button that only managers may press.

## 400, 422 or 409? | what is wrong? | form, meaning, or the moment

Ask what the client has to change:

- the **form**: broken JSON, a word where a number belongs. 400.
- the **meaning**: well written, but the quantity is minus 3. 422.
- the **moment**: a good request, but the order is already shipped, so it cannot be cancelled. 409.

Some APIs use 400 for the first two. That is fine too. Decide once, write it down, and do the same everywhere.

::: trap 200 with an error inside
```go run
func broken(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, `{"error": "database is down"}`)
}

srv := httptest.NewServer(http.HandlerFunc(broken))
defer srv.Close()

resp, err := http.Get(srv.URL)
if err != nil || resp.StatusCode != 200 {
	fmt.Println("something is wrong")
	return
}
defer resp.Body.Close()
var order struct{ Total int }
json.NewDecoder(resp.Body).Decode(&order)
fmt.Println("all good, total is", order.Total)
```

The client did everything right and was lied to. A cache may keep this answer, and your monitoring sees a healthy server. The body can explain an error, but the status must admit it.
:::

::: predict Which status does the client get?
```go run
h := func(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, "creating...")
	w.WriteHeader(http.StatusCreated)
}
w := httptest.NewRecorder()
h(w, httptest.NewRequest("POST", "/orders", nil))
fmt.Println(w.Code)
```
---
200. The status stands on the first line of an answer, before the body. The first write to the body has to send it, and without `WriteHeader` that is 200. Afterwards it is too late. A real server also logs `superfluous response.WriteHeader call`. The order is always: headers, status, body.
:::

::: exercise Choose the code
Give a status for each: (a) the client sends `{"qty": }`; (b) someone without a login asks for `/me`; (c) a new user picks a name that is taken; (d) your program divides by zero; (e) a report is ordered and will be ready in ten minutes; (f) a delete worked and there is nothing to say.
---
(a) 400, it is not JSON. (b) 401. (c) 409, the request is fine but the name is in use at this moment. Some APIs say 422. (d) 500. (e) 202, with a `Location` where the report can be asked for. (f) 204.
:::

::: quiz A client gets a 503, and another gets a 422. Which one should send the same request again a little later?
- [ ] The one with the 422
- [x] The one with the 503
- [ ] Both
- [ ] Neither
---
503 means that the server could not do it now. The request itself may be perfect. With 422 the same bytes will get the same no, today and tomorrow.
:::
