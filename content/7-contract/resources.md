---
title: "Resources: things with addresses"
key: Resource
lead: An API is a promise between two programs that are changed by different people on different days. Give every thing a steady address, let HTTP supply the verbs, and show only what you are ready to keep.
hook: "The rooms behind the door may be rebuilt, but the letter still arrives, because the address on the door stays the same."
roots: change, distance
links: "routing: the patterns that turn an address into a handler; packages: a package also shows a small outside and hides its inside; safe-methods: what each verb promises; tables-keys: a row is not the same thing as a resource"
terms: "API = the part of a program that other programs may use; resource = a thing that a client can name with an address; collection = a resource that holds others of one kind; representation = the bytes that show a resource at this moment, often JSON"
docs: "Resources, RFC 9110 | https://www.rfc-editor.org/rfc/rfc9110.html#name-resources; Building Protocols with HTTP, RFC 9205 | https://datatracker.ietf.org/doc/html/rfc9205; Resource names, AIP-122 | https://google.aip.dev/122"
---
```scene alt="Meera brings a letter to a house with the sign /orders/7. Inside, Mo is rebuilding with a hammer and bricks, and the sign stays the same."
ground(204); person(46,202,{who:'meera',look:'r',pose:'give',mood:'happy'}); path('M70 122H102V144H70Z M70 122L86 135L102 122',{fill:'w'}); path('M112 204V76H312V204',{}); door(150,204,{w:46,h:90}); box(114,82,74,24,'/orders/7',{fill:'y',mono:true,size:12.5}); line(196,76,196,204,{c:'dim',dash:true}); person(262,202,{who:'mo',look:'l',hr:[228,112]}); path('M226 118L214 86M206 92L222 82',{sw:4}); crate(284,180,22,24,'',{fill:'b'}); for (const [x,y] of [[200,186],[214,186],[207,168]]) box(x,y,14,16,'',{fill:'s',r:1}); text(212,56,'being rebuilt inside',{size:14,c:'soft'})
```

::: why
Inside one program, you can rename a field and change every line that uses it in the same minute. Across a network you cannot. The client is a phone app that was installed last year, or a program in another company, and you will never see its code. So whatever you show outside is a promise: it must be small enough to keep, and clear enough that a stranger guesses right.
:::

## Two programs, two release days | a promise | the other side changes later

A client written in January expects the field `total`. In March the server team finds a nicer name.

```go run
type Order struct {
	ID    int `json:"id"`
	Total int `json:"total"`
}

january := `{"id": 7, "total": 500}`
march := `{"id": 7, "amount": 500}`
for _, body := range []string{january, march} {
	var o Order
	err := json.Unmarshal([]byte(body), &o)
	fmt.Println("to pay:", o.Total, "error:", err)
}
```

Nothing crashes and no error appears. The customer pays 0. That is why an API is designed before it is written, and changed with [care](@versioning).

## Nouns get addresses | nouns | /orders is many, /orders/7 is one

A **resource** is a thing that a client can name: an order, a list of orders, the picture of a product. Its name is its path. The verb is not in the path, because HTTP already has verbs.

| Request | Means |
|---|---|
| `GET /orders` | show the collection |
| `POST /orders` | add one, the server picks its address |
| `GET /orders/7` | show this one |
| `PATCH /orders/7` | change a part of it |
| `DELETE /orders/7` | remove it |

Two paths and a few methods, and a reader who has seen `/orders` can guess `/products`. Plural names everywhere save the next guess.

```go run type
func show(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, "order "+r.PathValue("id"))
}

func add(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Location", "/orders/8")
	w.WriteHeader(http.StatusCreated)
}

mux := http.NewServeMux()
mux.HandleFunc("GET /orders/{id}", show)
mux.HandleFunc("POST /orders", add)

asks := []string{"GET /orders/7", "POST /orders", "DELETE /orders/7"}
for _, ask := range asks {
	method, path, _ := strings.Cut(ask, " ")
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(method, path, nil))
	h := w.Header()
	fmt.Println(ask, "->", w.Code, h.Get("Location"), h.Get("Allow"))
}
```

After a POST, the `Location` header tells the client where the new thing lives. The last line shows a gift from `ServeMux`: the path exists, the method does not, so it answers 405 and lists what is allowed.

## Nest one level, not four | one deep | an id needs no parents

`/customers/4/orders` is a good address: the orders **of** customer 4. But `/customers/4/orders/7/items/2` asks the client to know the whole family tree, and it breaks on the day an order moves to another customer. Order 7 has an id of its own, so `/orders/7/items` is enough.

What about actions, such as cancelling? Look for the noun that the action creates. A cancellation has a time and a reason, so it can be a resource too: `POST /orders/7/cancellation`.

## Show a shape you chose | own shape | copy out what you promise

The row in your database is yours to change. If you send it as it is, every column becomes a promise, and some should never leave the house.

```go run hl=8-11,14
type orderRow struct {
	ID         int
	Total      int
	CostPrice  int
	FraudScore float64
}

type orderJSON struct {
	ID    int `json:"id"`
	Total int `json:"total"`
}

func show(r orderRow) orderJSON {
	return orderJSON{ID: r.ID, Total: r.Total}
}

row := orderRow{ID: 7, Total: 500, CostPrice: 210, FraudScore: 0.8}
all, _ := json.Marshal(row)
chosen, _ := json.Marshal(show(row))
fmt.Println(string(all))
fmt.Println(string(chosen))
```

The second type looks like double work. It is the border: now you can rename the column, and nobody outside notices.

::: trap Big numbers do not travel well
JSON does not say how large a number may be. JavaScript, and Go when it reads into `any`, use a 64-bit floating point number, which is exact only up to 2 to the power of 53.

```go run
var got map[string]any
json.Unmarshal([]byte(`{"id": 9007199254740993}`), &got)
fmt.Printf("%.0f\n", got["id"])
```

The last digit changed: this is another order. If ids can get this large, send them as strings: `"id": "9007199254740993"`.
:::

::: predict Which address is best?
You want the address of one comment, number 12, under article 3 of user 9. Choose: `/getComment?id=12`, `/users/9/articles/3/comments/12` or `/comments/12`.
---
`/comments/12`. The first has a verb in the path. The second works, but it has three numbers that must agree, and the server has to decide what to say when they do not. For the list, `/articles/3/comments` is the natural address.
:::

::: exercise Design a library
A library has books and members. Members borrow books and bring them back. Write down the requests for: list the books, show one book, borrow a book, return it, show what member 5 has borrowed. Use no verb in a path.
---
```http
GET    /books
GET    /books/31
POST   /loans                {"book_id": 31, "member_id": 5}
PATCH  /loans/88             {"returned": true}
GET    /members/5/loans
```

The trick is the noun "loan": borrowing creates one. Bringing the book back changes that loan. `POST /loans/88/return`, with "return" as a noun, is as good. Choose one way and use it everywhere.
:::

::: quiz Why should the JSON type be separate from the database row type?
- [x] So that a change inside does not change the promise outside
- [ ] Because Go cannot turn a struct with many fields into JSON
- [ ] Because separate types are sent faster
---
The two change for different reasons and at different times. One type for both ties them together, and a new column becomes public without anyone deciding it.
:::
