---
title: "Idempotency keys: pay once, even if you ask twice"
key: Idempotency
lead: The network can lose an answer after the work is done. The client then asks again. A key that the client chooses lets the server see that it is the same wish, and not a second one.
hook: "Same ticket number, same coat: the cloakroom does not hand out a second coat because you ask twice."
roots: failure, truth
links: "safe-methods: GET and PUT may be repeated without a key; retries: the client side of the same story; at-least-once: queues deliver twice, and the cure is the same; transactions: the key and the work must be saved together"
terms: "idempotent = doing it twice has the same effect as doing it once; idempotency key = a value chosen by the client that marks repeated requests as one wish"
docs: "Idempotent Methods, RFC 9110 | https://www.rfc-editor.org/rfc/rfc9110.html#name-idempotent-methods; The Idempotency-Key header, IETF draft | https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/"
---
```scene alt="Zoya shows ticket 7 at a cloakroom for the second time. Mo points at the coat that already hangs under number 7."
ground(204); const z=person(62,202,{who:'zoya',look:'r',pose:'give',mood:'worried',say:'Did it work?'}); held(z,'7',{size:16,w:28}); line(150,60,300,60); path('M196 60V72M196 72L176 90V136H216V90Z',{fill:'y'}); text(196,54,'7',{mono:true,size:15}); path('M262 60V72',{c:'dim'}); text(262,54,'8',{mono:true,size:15,c:'soft'}); person(270,202,{who:'mo',look:'l',mood:'happy',hr:[226,112]}); text(172,172,'already here',{size:14})
```

::: why
Three things can happen to a request that got no answer: it never arrived, the server failed in the middle, or everything worked and only the **answer** was lost. From the client's chair all three look the same: silence. Asking again is right in the first case and charges the customer twice in the third. No waiting time can tell them apart, so the requests themselves have to carry something that does.
:::

## Silence has two meanings | silence | lost request or lost answer?

Here a server creates a payment for every POST. The client's first answer gets lost, so it asks again.

```go run hl=14-15
type Payments struct {
	made []string
}

func (p *Payments) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	p.made = append(p.made, r.FormValue("amount"))
	w.WriteHeader(http.StatusCreated)
}

payments := &Payments{}
ask := func() {
	r := httptest.NewRequest("POST", "/payments?amount=500", nil)
	payments.ServeHTTP(httptest.NewRecorder(), r)
}
ask() // the answer is lost on the way back
ask() // so the client tries again
fmt.Println("payments made:", len(payments.made))
```

HTTP calls a method [idempotent](@safe-methods) when many equal requests have the same intended effect as one. POST makes no such promise.

## The client names its wish | the key | chosen once, sent every time

The client makes a random key **before** the first try and sends the same key with every retry. A new purchase gets a new key. In Go, `uuid.New().String()` makes one.

```http
POST /payments HTTP/1.1
Idempotency-Key: 6f1c2a9e-5d0b-4c51-9f0e-2f1d7f3b8a10
Content-Type: application/json

{"amount": 500}
```

The header is a habit that many payment services share. The IETF, the group that writes the rules of the internet, is working on a standard for it, but at the end of 2026 that text is still a [draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/). In the draft the value stands in double quotes. So say in your documentation which name and form you use, and how long you remember a key.

Go's own `http.Client` knows the name too: when a kept connection breaks after the request went out and before an answer came, it repeats a GET **by itself**, but a POST only if this header is set.

## The server remembers the answer | remember | key seen? send the saved answer

```go run type
type Saved struct {
	Status int
	Body   string
}

type Server struct {
	mu    sync.Mutex
	seen  map[string]Saved
	count int
}

func (s *Server) Pay(key string) Saved {
	s.mu.Lock()
	defer s.mu.Unlock()
	if old, ok := s.seen[key]; ok {
		return old
	}
	s.count++
	answer := Saved{201, fmt.Sprintf(`{"payment": %d}`, s.count)}
	s.seen[key] = answer
	return answer
}

s := &Server{seen: map[string]Saved{}}
fmt.Println(s.Pay("6f1c"))
fmt.Println(s.Pay("6f1c"))
fmt.Println(s.Pay("a07d"))
fmt.Println("payments made:", s.count)
```

The second call gets the **first answer again**, not an error. For the client the retry looks exactly like a success, because it is one.

## Save the key with the work | one transaction | key and payment together, or neither

A map is gone when the program stops. A real server keeps the key in the database, and a unique constraint decides who came first, even when two copies arrive at the same moment on two machines.

```sql run
create table payments (
  id     bigint generated always as identity primary key,
  key    text not null unique,
  amount int  not null
);
insert into payments (key, amount) values ('6f1c', 500)
on conflict (key) do nothing returning id;
insert into payments (key, amount) values ('6f1c', 500)
on conflict (key) do nothing returning id;
select count(*) from payments;
```

The second insert returns no row: this wish was already granted. The key and the payment are saved in the same step. If they were two steps, a crash between them would leave a payment that nobody remembers. With many customers, make the pair unique, `unique (customer_id, key)`: otherwise a customer who sends the key of somebody else gets that person's answer.

::: trap A new key for every try
If the client makes the key inside its retry loop, each try is a new wish and nothing is protected. The key belongs to the wish, so make it where the wish is made: when the person presses the button.
:::

::: predict Same key, different amount
A client sends key `6f1c` with 500, and later key `6f1c` with 900. What should the server do?
---
Neither answer is right without a thought. Sending back the old one hides a bug in the client, and doing the new one breaks the promise. Good servers save a fingerprint of the request with the key and refuse a key that comes back with other content. The IETF draft uses status 422 for it.
:::

::: exercise Forget old keys
Keys cannot be kept for ever. Change `Saved` so that it holds the time it was made, and let `Pay` treat a key older than 24 hours as unknown. Let the caller pass the time in, so that you can test it.
---
```go run
type Saved struct {
	Body string
	At   time.Time
}

type Server struct {
	seen  map[string]Saved
	count int
}

func (s *Server) Pay(key string, now time.Time) Saved {
	if old, ok := s.seen[key]; ok && now.Sub(old.At) < 24*time.Hour {
		return old
	}
	s.count++
	s.seen[key] = Saved{fmt.Sprint("payment ", s.count), now}
	return s.seen[key]
}

s := &Server{seen: map[string]Saved{}}
noon := time.Date(2027, 1, 4, 12, 0, 0, 0, time.UTC)
fmt.Println(s.Pay("6f1c", noon).Body)
fmt.Println(s.Pay("6f1c", noon.Add(time.Hour)).Body)
fmt.Println(s.Pay("6f1c", noon.Add(25*time.Hour)).Body)
```
:::

::: quiz Why does the client, and not the server, choose the key?
- [ ] Because clients have better random numbers
- [x] Because only the client knows that two requests are the same wish
- [ ] Because the server may not store anything
---
To the server, a retry and a second purchase of the same thing look identical. The person who pressed the button once is the only one who knows.
:::
