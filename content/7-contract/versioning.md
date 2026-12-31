---
title: "Versioning: change without breaking"
key: Version
lead: Your API will change, and its clients will not change on the same day. Most changes can be made so that nobody notices. For the rest, build the new way beside the old one and name a date.
hook: "A town builds the new bridge beside the old one, lets the traffic move over, and closes the old one on the day the sign has announced."
roots: change
links: "modules: Go puts v2 into the import path for the same reason; resources: the promise that is being changed; migrations: the same dance with a database; releases: old and new code run at the same time"
terms: "breaking change = a change after which a correct client stops working; tolerant reader = a client that ignores what it does not know; deprecated = still works, but do not start using it; sunset = the day it stops"
docs: "The Deprecation header, RFC 9745 | https://www.rfc-editor.org/rfc/rfc9745.html; The Sunset header, RFC 8594 | https://www.rfc-editor.org/rfc/rfc8594.html; Go 1 compatibility | https://go.dev/doc/go1compat"
---
```scene alt="Two bridges between the same cliffs. The upper one is old and thin and has a sign: closes 1 June. People already walk over the strong new one below."
path('M2 92H56V200H2M318 92H264V200H318',{fill:'s'}); path('M56 92Q160 118 264 92',{c:'dim',dash:true,sw:2.6}); path('M56 70Q160 100 264 70',{c:'dim',sw:1.6}); for (const [x,y] of [[90,79],[125,84],[195,84],[230,79]]) line(x,y,x,y+20,{c:'dim',sw:1.4}); box(98,28,124,42,'old bridge\ncloses 1 June',{fill:'w',size:14}); line(120,70,120,84); line(200,70,200,84); line(48,196,272,196,{sw:5}); path('M56 214L90 198L124 214L158 198L192 214L226 198L264 214',{sw:2}); person(120,194,{who:'dev',look:'r',walk:true,mood:'happy',k:.62}); person(190,194,{who:'asha',look:'r',walk:true,mood:'happy',k:.62}); text(28,150,'new',{size:14}); arrow([14,164],[44,184],{c:'g'})
```

::: why
Two programs talk, and each is released by its own people on its own day. There is no moment at which you can change both. Phones keep an app for years, and a partner company has other plans this month. So between any two versions of your API there is a time in which both kinds of client are calling. A change is good if it works during that time.
:::

## Adding is safe | add | old readers skip what they do not know

A **tolerant reader** takes the fields it needs and ignores the rest. Go's decoder does that by itself:

```go run type
type Order struct { // a client from last year
	ID    int `json:"id"`
	Total int `json:"total"`
}

today := `{"id": 7, "total": 500, "currency": "INR", "gift": true}`
var o Order
err := json.Unmarshal([]byte(today), &o)
fmt.Println(o, err)
```

So these changes are quiet: a new field in an answer, a new **optional** field in a request, a new address, a new method on an address. Tell your clients in the documentation that new fields may come at any time.

## What breaks a client | break | remove, rename, retype, demand

| Change | Why it hurts |
|---|---|
| remove or rename a field | the old client reads zero, or stops |
| change a type, `500` to `"500"` | decoding fails |
| change a meaning, rupees to paise | works, and is wrong |
| require a new field in a request | old requests are refused |
| make a limit smaller | what worked yesterday fails |
| a new value in a fixed list, `"status": "lost"` | clients that know only three values |

The last one surprises people. Say early in your documentation what a client should do with a value it has never seen.

::: trap The same name with another type
The field `total` was in paise, the small coin. "Rupees are nicer, so I send 5.50 instead of 550."

```go run
type Order struct {
	Total int `json:"total"`
}

var o Order
err := json.Unmarshal([]byte(`{"total": 5.50}`), &o)
fmt.Println(o.Total, err)
```

This client at least complains. A client in another language may go on, and charge 5 paise instead of 550. A new meaning needs a new **name**: add `total_rupees`, and keep `total` as it was.
:::

## Two doors, one house | /v1 and /v2 | a new door beside the old

When there is no quiet way, open a second address and keep the first. A version in the path is the plainest form: everyone can see it in a log.

```go run hl=14-15
type Order struct{ ID, Paise int }

func load(id string) Order { return Order{ID: 7, Paise: 55050} }

v1 := func(w http.ResponseWriter, r *http.Request) {
	o := load(r.PathValue("id"))
	fmt.Fprintf(w, `{"id": %d, "total": %d}`, o.ID, o.Paise/100)
}
v2 := func(w http.ResponseWriter, r *http.Request) {
	o := load(r.PathValue("id"))
	fmt.Fprintf(w, `{"id": %d, "total_paise": %d}`, o.ID, o.Paise)
}
mux := http.NewServeMux()
mux.HandleFunc("GET /v1/orders/{id}", v1)
mux.HandleFunc("GET /v2/orders/{id}", v2)

for _, path := range []string{"/v1/orders/7", "/v2/orders/7"} {
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
	fmt.Println(path, w.Body)
}
```

Only the door differs. Both call the same `load`, so a mistake inside is repaired once. A second version is a cost that you pay every day: tests, documentation, questions. Many APIs live for years with `/v1` and quiet changes only.

## Announce, watch, close | a date | say when, count who, then close

1. **Say it**, in the documentation and in every answer of the old door. There are two headers for it: `Deprecation` tells since when it is discouraged, `Sunset` when it will stop.
2. **Count** who still comes. Log the client's name with each call to `/v1`, and write to them.
3. **Close** it on the date, not before. Answer 410 Gone, with a sentence that points to the new door.

```go run
since := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)
until := time.Date(2027, 6, 1, 0, 0, 0, 0, time.UTC)

h := http.Header{}
h.Set("Deprecation", fmt.Sprint("@", since.Unix()))
h.Set("Sunset", until.Format(http.TimeFormat))
h.Set("Link", `</docs/v2>; rel="deprecation"`)
h.Write(os.Stdout)
```

The two dates have different forms because the two standards are of different age.

::: predict Which of these can go live today?
(a) An answer gets a new field `delivery_note`. (b) The field `name` is split into `first_name` and `last_name`, and `name` is removed. (c) The largest page size falls from 100 to 50. (d) The path `/orders` also accepts QUERY.
---
(a) and (d). For (b), add the two new fields and keep `name`: then it can go live as well. (c) breaks the client that asks for 100 and takes a page of 50 for the last one. If your answer always says whether [more is to come](@pagination), and you cut the size quietly, a careful client survives it. Still, look at your logs first.
:::

::: exercise Keep the old name alive
The field `total` was always in paise, and people keep reading it as rupees. It should be called `total_paise`. Write a type for the answer that serves old and new clients at once, filled from one number.
---
```go run
type orderOut struct {
	ID         int `json:"id"`
	Total      int `json:"total"` // old name, remove after 1 June 2027
	TotalPaise int `json:"total_paise"`
}

func out(id, paise int) orderOut {
	return orderOut{ID: id, Total: paise, TotalPaise: paise}
}

b, _ := json.Marshal(out(7, 55050))
fmt.Println(string(b))
```

First add the new one, then move the readers, then remove the old one. You will meet these three steps again when a [database](@migrations) has to change.
:::

::: quiz Which change needs no new version?
- [x] A new field in the answer
- [ ] The same field, now in another currency
- [ ] A field in the request that is now required
- [ ] A clearer name for a field
---
A client that ignores unknown fields never notices it. The other three make a program wrong that was right yesterday.
:::
