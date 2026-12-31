---
title: "What is a backend?"
key: Backend
lead: A backend is a program that waits for questions from other machines, keeps what must last, and answers. It is that small, and everything in the second half of this map follows from it.
hook: "Everybody has a phone, but there is only one seat plan, and it lies on the counter."
roots: truth, many
links: "channels: here a goroutine plays the counter; why-databases: where the book of the counter really lies; stateless: why the counter itself should remember nothing; one-request: the whole journey once more, at the end"
terms: "backend = a program that waits for requests from other machines, keeps shared data and answers; client = the side that asks, such as an app or a browser; server = the side that waits and answers; state = everything a program has to remember"
docs: "RFC 9110: Connections, Clients, and Servers | https://www.rfc-editor.org/rfc/rfc9110.html#section-3.3"
---
```scene alt="Three people with phones stand around one counter. On the counter lies one seat plan. Mo stands behind it. All three point at the same last free seat."
ground(204); person(160,186,{who:'mo',mood:'calm',pose:'both',k:.95,say:'One seat left.'}); path('M94 150H226V204H94Z',{fill:'s'}); path('M88 142H232V152H88Z',{fill:'w'}); cells(122,154,[['x','r'],['x','r'],['7','y']],{cw:25,h:26,size:14}); person(34,202,{who:'asha',look:'r',mood:'happy',pose:'point',hr:[74,122]}); person(286,202,{who:'dev',look:'l',mood:'happy',pose:'point',hr:[246,122]}); box(67,106,13,23,'',{fill:'b',r:3}); box(240,106,13,23,'',{fill:'b',r:3}); text(160,198,'seats',{size:13})
```

::: why
Your phone could do nearly everything alone: calculate, draw, even store your files. What it cannot do alone is know what **others** did. Two people want the last seat in a train. If each phone decides for itself, both say yes. So somewhere there must be one place that everybody asks, and this place has to be awake at all hours, remember what it promised, and answer strangers. The program in this place is the backend.
:::

## It waits, and it answers | wait, answer | a loop: question in, answer out

A normal program begins, works and ends. A **server** begins and then waits, for years if you let it. The side that asks is called the **client**. Without any network, this is the whole idea, with a [channel](@channels) in place of the cable:

```go run type
type question struct {
	who    string
	answer chan string
}

func counter(ask chan question) {
	seats := 1
	for q := range ask {
		if seats == 0 {
			q.answer <- "sorry, sold out"
			continue
		}
		seats--
		q.answer <- "the seat is yours"
	}
}

ask := make(chan question)
go counter(ask)
for _, who := range []string{"Asha", "Dev"} {
	q := question{who, make(chan string)}
	ask <- q
	fmt.Println(who, "hears:", <-q.answer)
}
```

`counter` never speaks first. That is true for HTTP as well: the client begins, the server answers. In this branch you replace the channel by a real wire, piece by piece.

## One place that is right | shared truth | many copies disagree, one place decides

What if every phone kept its own number of seats?

```go run
phones := map[string]int{"Asha": 1, "Dev": 1} // a copy each
sold := 0
for _, who := range []string{"Asha", "Dev"} {
	if phones[who] > 0 {
		phones[who]--
		sold++
	}
}
fmt.Println("seats: 1, sold:", sold)
```

Each phone is right about its own copy, and together they are wrong. There are other good reasons to keep things out of the phone: it can be lost, it can be changed by its owner, and it is asleep when somebody else has a question. So the client shows things and asks. The server decides.

## What must last is written down | state | memory ends with the program

**State** is what a program has to remember. A backend that crashes and starts again must not have forgotten who bought the seat. Here is a program that counts its visitors twice, in a variable and in a file:

```go run file=main.go quiet
package main

import (
	"fmt"
	"os"
	"strconv"
)

var inMemory int

func main() {
	inMemory++

	b, _ := os.ReadFile("visits.txt") // empty the first time
	onDisk, _ := strconv.Atoi(string(b))
	onDisk++
	err := os.WriteFile("visits.txt", []byte(strconv.Itoa(onDisk)), 0o644)

	fmt.Println("memory:", inMemory, " disk:", onDisk, " error:", err)
}
```

```sh run with=main.go
$ go build -o visits .
$ ./visits
$ ./visits
$ ./visits
```

Each start is a new life for the variable. The file remembers. When two copies of this program run at the same moment, the file goes wrong too, and that is where [databases](@why-databases) come in.

## Seven facts meet here | the seven facts | each later lesson answers to one

The [seven roots](@seven-roots) of this map are nowhere so close together as in a backend:

| The fact | What it does to a backend | Where you meet it |
|---|---|---|
| It is all bytes | A question arrives as bytes and has to be read | [HTTP by hand](@http-by-hand) |
| Distance takes time | Every question travels, and the way back too | [TCP](@tcp), [latency](@latency) |
| Many at once | Two people want the same seat | [Transactions](@transactions) |
| Parts fail | The answer gets lost after the work is done | [Idempotency](@idempotency) |
| Memory forgets | A restart must lose nothing | [The log on disk](@write-ahead-log) |
| You do not know who is asking | The sender may be lying | [Validation](@validation), [permissions](@permissions) |
| Code changes | You release while people are using it | [Versioning](@versioning), [releases](@releases) |

When a new tool or word meets you, ask which of these facts it answers to. You will understand it faster, and you will also see when you do not need it.

::: trap Trusting the app because you wrote it
"The app checks the price before it sends the order." Anyone can send requests to your server without your app, with one line in a terminal. What the client says is a **claim**. The server checks everything that matters again.
:::

::: predict Where should it live?
A game has a high-score list for all players, and a setting for the volume of the sound. Which one belongs on the server?
---
The list, because everybody has to see the same one and nobody should be able to write a score into it by hand. The volume concerns one phone only. It works without a network when it stays there.
:::

::: exercise Give the counter a second question
Let the counter answer `"how many"` with the number of free seats, and `"buy"` as before. Ask how many, buy, and ask again.
---
```go run
type question struct {
	what   string
	answer chan string
}

func counter(ask chan question) {
	seats := 1
	for q := range ask {
		switch {
		case q.what == "how many":
			q.answer <- fmt.Sprint(seats, " free")
		case q.what == "buy" && seats > 0:
			seats--
			q.answer <- "yours"
		default:
			q.answer <- "no"
		}
	}
}

ask := make(chan question)
go counter(ask)
for _, what := range []string{"how many", "buy", "how many", "buy"} {
	q := question{what, make(chan string)}
	ask <- q
	fmt.Println(what, "->", <-q.answer)
}
```

Because one goroutine owns `seats` and takes one question at a time, no two buyers can get the same seat. Remember this picture when you come to [transactions](@transactions).
:::

::: quiz Why can the last seat not be sold by the phones alone?
- [ ] Phones are too slow
- [ ] Phones have too little memory
- [x] No phone knows what the other phones have promised
---
Speed is no problem. What is missing is one place that sees all wishes and decides, one after the other.
:::
