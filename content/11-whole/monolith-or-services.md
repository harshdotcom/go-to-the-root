---
title: "One program or many?"
key: One or many
lead: You can build a system as one program with clean rooms, or as many programs that talk over the network. The second looks modern. It also turns every function call into something that can fail.
hook: "A house with good inner walls is easier to live in than ten huts across a river."
roots: distance, change, failure
links: "packages: walls inside one program; layers: where a later cut can go; latency: what a call costs when it leaves the machine; at-least-once: what you need as soon as two programs share a job; releases: the best reason to split"
terms: "monolith = one program that holds the whole system; service = a program with its own data and its own releases, reached over the network; modular monolith = one program with strict walls between its parts"
docs: "MonolithFirst (Martin Fowler) | https://martinfowler.com/bliki/MonolithFirst.html; Monolith to Microservices, chapter list and summary (Sam Newman) | https://samnewman.io/books/monolith-to-microservices/"
---
```scene alt="On the left a house with three rooms. On the right three small huts with a river between them and a letter that floats away."
ground(204); path('M20 100L80 62L140 100V202H20Z',{fill:'y'}); line(60,100,60,202); line(100,100,100,202); line(20,100,140,100); text(80,40,'one house',{size:14}); for (const [x,y] of [[192,120],[286,120],[240,196]]) { path(`M${x-22} ${y-22}L${x} ${y-42}L${x+22} ${y-22}V${y}H${x-22}Z`,{fill:'w'}) } path('M170 146C200 134 214 158 240 144C266 132 284 156 312 142',{c:'b',sw:3}); box(228,96,24,16,'',{fill:'r'}); text(240,40,'three huts',{size:14})
```

::: why
Inside one program, a call takes nanoseconds, always arrives, and either everything is running or nothing is. Between two programs the same call is a message over a network: it takes a thousand times longer or more, it can get lost, and the other side can be down or one version behind. So a cut between programs is paid for on every call. It is worth it when the cut buys something that a wall inside the program cannot.
:::

## What a cut costs | the price | slower, may fail, no shared transaction

```go run vary type
total := func(prices []int) int {
	sum := 0
	for _, p := range prices {
		sum += p
	}
	return sum
}
prices := []int{250, 100, 80}

server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, total(prices))
}))
defer server.Close()

const n = 1000
start, sum := time.Now(), 0
for range n {
	sum += total(prices)
}
inside := time.Since(start) / n

start = time.Now()
for range n {
	resp, err := http.Get(server.URL)
	if err != nil {
		panic(err)
	}
	io.Copy(io.Discard, resp.Body)
	resp.Body.Close()
}
outside := time.Since(start) / n

fmt.Println("a call:          ", inside)
fmt.Println("over the network:", outside, sum > 0)
```

And this is the friendly case: both ends on one machine. Speed is not even the worst part. A [transaction](@transactions) ends at the border of its database. Between two services you need an [outbox](@at-least-once), retries and [idempotent](@idempotency) receivers for what used to be one `COMMIT`.

## What a cut buys | the gain | own releases, own size, own fate

- **Own releases.** Two teams no longer wait for each other. This is the usual reason, and it is about people, not computers.
- **Own size.** The part that makes pictures needs eight strong machines, the rest needs two small ones.
- **Own fate.** If the search falls over, people can still pay. Only true if the others do not wait for it.

If none of these is a real need today, the cut is only cost.

## Walls first | walls first | packages with a door, one program

Give each part a package with a small public side, and keep the rest in `internal`. Each part reads only **its own tables**. Then you have most of the order and none of the network:

```text
shop/
  cmd/shop/main.go        connects the parts
  internal/orders/        Service, its store, its tables
  internal/stock/         Service, its store, its tables
  internal/mail/          reads the outbox
```

`orders` asks for what it needs through a [small interface](@small-interfaces). Today a struct in the same program stands behind it. If one day it must be another service, a client with the same methods takes its place, and only `main` changes. The callers still have to learn that the answer can now be slow or missing.

## When you do cut | cut by data | one owner for each table

Cut where little has to pass: along the tables, not along the layers. A "database service" that everybody calls for everything is one program with a network in the middle. Each fact has one owner, and the others ask for it or keep a copy that may be [a little old](@consistency).

::: trap The distributed monolith
Five services, one shared database, and a change that needs all five released on the same evening. That has every cost of both ways. The sign is simple to see: count how many services your last ten changes touched.
:::

::: predict Four in a row
A page needs four services, one after the other. Each one answers correctly 99.9% of the time. How often does the page work?
```go run
ok := 1.0
for range 4 {
	ok *= 0.999
}
fmt.Printf("%.2f%%\n", ok*100)
fmt.Printf("%.1f hours a month without it\n", (1-ok)*30*24)
```
---
Each link in the chain adds its own failures. Four good services in a row are worse than each one alone. [Timeouts](@timeouts), a plan B and fewer links help.
:::

::: exercise Find the cut
A shop has these parts: catalogue, basket, orders, payments, e-mail, and pictures that are made smaller. Which one would you take out first, and why? Which two would you never separate?
---
A good first one is **pictures**: it needs a lot of processor time, nobody waits for it, and it shares almost no data. **E-mail** is another, because it already works from a queue. **Orders and payments** are the pair to keep together for as long as you can: they must agree, and one transaction does that for free.
:::

::: quiz What is the best reason to split a service out?
- [ ] The program has more than 50,000 lines
- [ ] Services are the modern way
- [x] A part must be released, scaled or allowed to fail on its own
---
Size alone is answered by packages. Only a need that a wall inside one program cannot meet is worth a network.
:::
