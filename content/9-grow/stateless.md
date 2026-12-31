---
title: "Stateless servers: any copy can answer"
key: Stateless
lead: If a server remembers you in its own memory, only that one server can help you. Move the memory out, and every copy is as good as every other. Then you can add one, restart one, or lose one.
hook: "A waiter who keeps your order in the head is the only one who can serve you. Written on a slip, any waiter can."
roots: truth, many
links: "why-databases: where the state goes; sessions-tokens: who are you, without the server remembering; closures: a counter in a closure is state too; graceful-shutdown: a copy you can stop at any time"
terms: "state = what a program remembers from one request to the next; stateless server = a server that keeps nothing it cannot lose between two requests; sticky session = always sending one person to the same server"
docs: "The Twelve-Factor App: Processes | https://12factor.net/processes; HTTP is stateless, RFC 9110 | https://www.rfc-editor.org/rfc/rfc9110.html#section-3.3"
---
```scene alt="Ravi, a waiter, has an order in his head only. Next to him, an order hangs as a slip on a board, and two other waiters can both read it."
ground(204); thought(8,14,92,50,'2 teas',[52,84],{fill:'w'}); person(52,202,{who:'ravi',look:'r',mood:'worried'}); line(112,30,112,196,{c:'dim',dash:true}); box(168,40,96,64,'',{fill:'s'}); paper(190,50,54,40,'2 teas',{size:11.5}); person(156,202,{who:'meera',look:'r',mood:'happy',k:.8,hr:[180,120]}); person(282,202,{who:'dev',look:'l',mood:'happy',k:.8,hr:[256,120]})
```

::: why
One machine is not enough for ever, and one machine can break. So you want several copies of the same program. But a program that keeps something in its own memory is no longer a copy of the others: it knows something they do not. Memory also [forgets](@why-databases) when the program stops. Both problems have one answer. Keep nothing in the server that you cannot afford to lose between two requests.
:::

## What a server remembers ties you to it | tied to one | only the server that knows you can help

Here a shop keeps each basket in a map. Two copies run, and the requests go to them in turn, as a [load balancer](@load-balancing) would send them.

```go run type hl=2
type Shop struct {
	baskets map[string][]string
}

func (s *Shop) Add(user, item string) []string {
	s.baskets[user] = append(s.baskets[user], item)
	return s.baskets[user]
}

copies := []*Shop{
	{baskets: map[string][]string{}},
	{baskets: map[string][]string{}},
}
for i, item := range []string{"tea", "milk", "sugar", "cups"} {
	c := i % len(copies)
	fmt.Printf("copy %d says: %v\n", c, copies[c].Add("asha", item))
}
```

Asha put four things in one basket and sees two halves, one after the other. Nothing is wrong with the code of the shop. It was right for one copy and is wrong for two.

You could send Asha to the same copy every time. This is called a **sticky session**. It hides the problem until that copy is restarted, and then the basket is gone. It also stops you from sharing the work evenly.

## Move the memory out | state outside | in a database, or in the request itself

A piece of state has three good homes:

- a **database**, if it must not be lost,
- a **shared store** in memory, such as Redis, if it may be lost but all copies need it,
- the **request**, if the client can carry it: a page number, a filter, a signed [token](@sessions-tokens).

HTTP was made for this. Its standard calls it a stateless protocol: each request can be understood on its own.

```sql file=schema.sql run
create table basket (
  id   bigint generated always as identity primary key,
  who  text not null,
  item text not null
);
```

```go run with=schema.sql hl=12
package main

import (
	"database/sql"
	"fmt"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
)

type Shop struct {
	db *sql.DB // a connection to the state, not the state
}

func (s *Shop) Add(user, item string) (n int, err error) {
	_, err = s.db.Exec(
		"insert into basket (who, item) values ($1, $2)", user, item)
	if err != nil {
		return 0, err
	}
	err = s.db.QueryRow(
		"select count(*) from basket where who = $1", user).Scan(&n)
	return n, err
}

func main() {
	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		panic(err)
	}
	defer db.Close()
	copies := []*Shop{{db}, {db}, {db}}
	for i, item := range []string{"tea", "milk", "sugar", "cups"} {
		c := i % len(copies)
		n, err := copies[c].Add("asha", item)
		fmt.Printf("copy %d says: %d in the basket %v\n", c, n, err)
	}
}
```

Three copies, one basket.

## Now a copy is worth nothing | any copy | add, restart or lose one freely

Once no copy is special, hard things become ordinary:

- **More visitors?** Start more copies. They have nothing to learn first.
- **New version?** Start a new copy, stop an old one, one at a time.
- **A machine dies?** The next request goes to another one.

```scene w=640 h=200 alt="Requests go to three equal servers. The second one is crossed out, and its requests go to the other two. All of them read and write one database." cap="The servers are equal. The one special thing is the database."
person(40,192,{who:'asha',look:'r',pose:'give',k:.85}); arrow([92,110],[196,46],{}); arrow([92,116],[196,164],{}); arrow([92,113],[196,106],{c:'dim',dash:true}); const a=box(204,24,110,40,'copy 1',{fill:'w'}),b=box(204,84,110,40,'copy 2',{fill:'w'}),c=box(204,144,110,40,'copy 3',{fill:'w'}); cross(300,104,12); arrow([318,46],[452,90]); arrow([318,164],[452,122]); box(460,74,120,64,'database',{fill:'y'}); text(520,162,'the only memory',{size:14,c:'soft'})
```

You did not remove the state. You put all of it in one place that is made for keeping things, and [the rest of this branch](@replication) is about that place.

::: note What may stay inside
A [cache](@caching) in the memory of a server is fine, if losing it costs only time. A pool of open connections is fine too. Ask one question: if this copy stops now, is something lost that a person will miss?
:::

::: trap The uploaded picture
A program saves an uploaded picture with `os.WriteFile` and shows it on the next page. On your laptop this always works. With three copies, the picture is there for about one request in three, and after the next release it may be gone, because the new copy starts with a fresh disk. The disk of a server is also memory of that server. Files belong in a shared store made for files.
:::

::: predict A limit that is not a limit
Each copy counts requests in a map and refuses a person after 100 in a minute. You run three copies behind a balancer that takes them in turn. How many requests can one person make in a minute?
---
Up to 300. Each copy sees only its own third. Either all copies share one counter, or each copy allows a third and you accept that the limit is not exact.
:::

::: exercise Find the state
This counter gives each visitor a number. Two copies would give the same number twice. Change `Desk` so that the number comes from outside, through an interface `Counter` with one method `Next() int`. Then let two desks share one counter.
---
```go run
type Counter interface{ Next() int }

type Shared struct {
	mu sync.Mutex
	n  int
}

func (s *Shared) Next() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.n++
	return s.n
}

type Desk struct{ numbers Counter }

func (d Desk) Greet(name string) string {
	return fmt.Sprintf("%s is number %d", name, d.numbers.Next())
}

shared := &Shared{}
a, b := Desk{shared}, Desk{shared}
fmt.Println(a.Greet("Asha"))
fmt.Println(b.Greet("Ravi"))
fmt.Println(a.Greet("Om"))
```

On two machines, `Shared` would be a sequence in the database. The desks would not change, because they only know [the interface](@interfaces).
:::

::: quiz Which of these makes a server stateful in the harmful way?
- [ ] It opens ten connections to the database when it starts
- [x] It keeps the half-filled order of a customer in a map until the last step
- [ ] It keeps the parsed page templates in memory
---
Connections and templates can be made again by any copy. The half-filled order exists nowhere else, so this copy may not be stopped, and no other copy can go on with it.
:::
