---
title: "Other stores: the shape of the question"
key: Other stores
lead: A relational database is a very good start. Other stores give up some of its abilities and are much better at one kind of question. Learn to see which question you have before you add one.
hook: "A wardrobe, a drawer of keys, a library catalogue and a diary all hold things. You would not look for a word in the wardrobe."
roots: bytes, distance
links: "why-databases: what you give up when you leave; tcp: the Redis protocol is a few lines over a connection; maps: a key-value store is a map that others can reach; at-least-once: the outbox keeps a second store in step"
terms: "key-value store = a map on another machine, one value for each key; document store = keeps whole JSON-like objects; column store = keeps each column together, for sums over many rows; inverted index = for each word, the list of texts that hold it; RESP = the protocol that Redis speaks"
docs: "Redis serialization protocol | https://redis.io/docs/latest/develop/reference/protocol-spec/; JSON Types, PostgreSQL 16 | https://www.postgresql.org/docs/16/datatype-json.html"
---
```scene alt="Asha looks at four ways to keep things: a board with keys, a folder, a card catalogue and a diary."
ground(204); const p=person(44,202,{who:'asha',look:'r',mood:'think',pose:'think'}); box(98,26,96,66,'',{fill:'s'}); for(let i=0;i<4;i++){dot(112+i*22,40,2.4); path(`M${112+i*22} 42V48`); ring(112+i*22,54,5,5,{fill:'y'}); path(`M${112+i*22} 59V76M${112+i*22} 70h5M${112+i*22} 75h5`)} text(146,110,'by key',{size:14}); path('M212 34H246L254 26H300V92H212Z',{fill:'y'}); paper(222,40,68,44,3); text(256,110,'whole things',{size:14}); for(let r=0;r<2;r++)for(let c=0;c<4;c++){box(98+c*24,128+r*24,24,24,'',{fill:'w',r:2}); line(105+c*24,144+r*24,115+c*24,144+r*24,{sw:2})} text(146,192,'by word',{size:14}); path('M212 130H256V176H212ZM256 130H300V176H256Z',{fill:'w'}); for(let i=0;i<4;i++){line(218,140+i*9,250,140+i*9,{c:'dim',sw:1.5}); if(i<2) line(262,140+i*9,294,140+i*9,{c:'dim',sw:1.5})} text(256,194,'in order',{size:14})
```

::: why
Every store lays its bytes out in some order, and one order cannot be the best for every question. If a whole row lies together, reading one order is fast and adding up one column over a million orders is slow. Turn the layout round, and it is the other way. So a store is a decision, made in advance, about which question will be cheap. Specialised stores decide more strongly, and in return they give up other things: joins, transactions, or free questions.
:::

## Start with one | relational first | one database, until a number says no

One PostgreSQL gives you tables, constraints, transactions, and any question you think of later. It can also do a little of what the others do. Here it keeps documents and finds words:

```sql run
create table notes (id int primary key, body jsonb);
insert into notes values
  (1, '{"title": "Cooking tea", "tags": ["kitchen"]}'),
  (2, '{"title": "Cooks and kettles", "tags": ["kitchen", "work"]}'),
  (3, '{"title": "Bicycle", "tags": ["garage"]}');

select id from notes where body @> '{"tags": ["work"]}';

select id, body->>'title' as title from notes
where to_tsvector('english', body->>'title')
   @@ to_tsquery('english', 'cook');
```

`@>` asks whether the document contains this part. `to_tsvector` cuts a text into words and removes the endings, so "cook" finds "Cooking" and "Cooks". Both can have an index.

Each new store is one more thing to install, to back up, to watch at night, and one more copy to [keep fresh](@stale-caches). Add one when you have measured that the first cannot do it.

## A map for everybody | key-value | Redis: a map in memory, over TCP

You have seen [caches](@caching) and [counters](@stateless) that several servers must share. Redis is a program that keeps such things in memory and answers over TCP. Its language is so small that you can speak it by hand. A command is a list of strings, each with its length in front:

```go plain file=main.go hl=13-16
package main

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
)

func command(args ...string) string {
	s := fmt.Sprintf("*%d\r\n", len(args)) // how many parts
	for _, a := range args {
		s += fmt.Sprintf("$%d\r\n%s\r\n", len(a), a) // bytes, then text
	}
	return s
}

func reply(r *bufio.Reader) string {
	line, err := r.ReadString('\n')
	if err != nil {
		return "broken line: " + err.Error()
	}
	line = strings.TrimRight(line, "\r\n")
	if line[0] != '$' { // + a word, : a number, - an error
		return line
	}
	n, _ := strconv.Atoi(line[1:])
	if n < 0 {
		return "(nothing)"
	}
	body := make([]byte, n+2) // the text and its \r\n
	io.ReadFull(r, body)
	return string(body[:n])
}

func main() {
	conn, err := net.Dial("tcp", "localhost:6379")
	if err != nil {
		fmt.Println(err)
		return
	}
	defer conn.Close()
	in := bufio.NewReader(conn)
	fmt.Printf("%q\n", command("GET", "tea"))
	for _, c := range []string{
		"SET tea 350", "GET tea", "GET milk", "INCR visits", "INCR visits",
		"SET code 7421 EX 60", "TTL code", "SET name asha", "INCR name",
	} {
		io.WriteString(conn, command(strings.Fields(c)...))
		fmt.Printf("%-24s %s\n", c, reply(in))
	}
}
```

```sh run with=main.go setup="redis-server --port 6379 --save '' --daemonize yes >/dev/null; sleep 0.3"
$ go run .
```

`INCR` reads, adds and writes in one step, so two servers cannot lose a count. `EX 60` is a [TTL](@stale-caches): after 60 seconds the key is gone. What you give up: you can ask only by key, and the data must fit in memory. Redis can write to disk too, but read its settings before you call it the truth. In a real program use a client library.

## Turn the layout round | the question decides | rows, columns, words or a log

**Columns.** "The sum of all amounts this year" needs one number from each row. A **column store** keeps all amounts next to each other, and does not read the names and addresses at all.

```go run
const rows, columns = 10_000_000, 20
const size = 8 // bytes for each value
fmt.Println("rows together:   ", rows*columns*size/1_000_000, "MB to read")
fmt.Println("columns together:", rows*1*size/1_000_000, "MB to read")
```

**Words.** To find a word in a million texts, turn the texts round. For each word, keep the list of texts that hold it. This is an **inverted index**, and search engines are built on it.

```go run type hl=9
texts := []string{
	"tea with milk",
	"coffee with milk",
	"green tea",
}
index := map[string][]int{}
for id, t := range texts {
	for _, w := range strings.Fields(t) {
		index[w] = append(index[w], id)
	}
}
fmt.Println("milk:", index["milk"])
fmt.Println("tea: ", index["tea"])
```

**Whole things.** A **document store** keeps an order with all its lines as one object. Reading it is one step. Changing the name of a product inside a million orders is a million steps.

**A log.** Some data is a list of events that is only added to. A log store such as Kafka cuts the list into parts, keeps the order inside each part, and each reader remembers how far it has read. So ten different programs can read the same events, each at its own speed.

## Two stores, one truth | one truth | the others are copies you can rebuild

As soon as the same fact is in two stores, you must decide who is right. Make one store the **source**, usually the relational one. All others are filled from it, by a job or through the [outbox](@at-least-once), and may be a little behind.

```scene w=640 h=180 alt="A database marked as the truth sends its changes through an outbox to a cache, a search index and a column store." cap="If a copy is broken, throw it away and fill it again."
box(24,56,140,68,'PostgreSQL',{fill:'y',size:16}); text(94,144,'the truth',{size:14}); arrow([168,90],[262,90],{label:'changes'}); box(268,64,96,52,'outbox',{fill:'w'}); [['cache',14],['search index',72],['sums, by column',130]].forEach(([t,y],i)=>{arrow([368,90],[462,y+18],{}); box(468,y,150,36,t,{fill:'b',size:14.5})})
```

A test for a healthy design: could you delete the search index today, and build it again tomorrow? If yes, it is a copy. If no, you have two truths.

::: trap Save here, then save there
The handler writes to the database and then to the search index. The second call fails, or the program stops in between. Now the search shows an article that was deleted, and no error is written anywhere. The two stores share no transaction. Write once, in one store, and let the change travel from there.
:::

::: predict Which store?
Four wishes: (1) sessions that end after an hour, (2) "similar words" in a shop search over ten million products, (3) booking a seat, (4) yearly sales for each country over a billion rows. Which kind of store fits each?
---
(1) Key-value with a TTL. (2) An inverted index, so a search engine. (3) Relational, because two people must not get one seat, and that needs a transaction. (4) A column store. And with a thousand times less data, PostgreSQL would do all four.
:::

::: exercise Two words
Use the inverted index from above and find the texts that hold **both** words. The lists are sorted, so you can walk along both at the same time, without looking at any text.
---
```go run
func both(a, b []int) (out []int) {
	for len(a) > 0 && len(b) > 0 {
		switch {
		case a[0] < b[0]:
			a = a[1:]
		case a[0] > b[0]:
			b = b[1:]
		default:
			out = append(out, a[0])
			a, b = a[1:], b[1:]
		}
	}
	return out
}

tea := []int{0, 2, 5, 9}
milk := []int{0, 1, 5, 8, 9}
fmt.Println(both(tea, milk))
```

The time depends on the length of the two lists and not on the number of texts.
:::

::: quiz You begin a new product with a small team. Which store do you choose first?
- [ ] One of each kind, to be ready for growth
- [ ] A document store, because tables cannot change later
- [x] One relational database
---
Tables can change, with [migrations](@migrations). One relational database answers questions that you do not know yet, and keeps its promises. Add a second store when a measured problem asks for it.
:::
