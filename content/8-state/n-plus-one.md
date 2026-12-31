---
title: "N plus one: do not walk to the shop ten times"
key: N + 1
lead: One query for the list, and then one more for each line of it. Every query is fast and the page is slow, because the way there and back is paid each time.
hook: "With ten things on your list you go to the shop once, not ten times."
roots: distance
links: "for-loops: a loop is cheap until there is a trip inside; go-and-sql: every query is a round trip; latency: why the trip costs more than the work; monolith-or-services: the same mistake between services, and worse"
terms: "round trip = a question travels there and the answer travels back; N+1 query = one query for a list and then one for each of its N rows; batch = many questions sent as one"
docs: "ANY with an array | https://www.postgresql.org/docs/16/functions-comparisons.html#FUNCTIONS-COMPARISONS-ANY-SOME; Table expressions: joins | https://www.postgresql.org/docs/16/queries-table-expressions.html"
---
```scene alt="Ravi runs back and forth between house and shop with one egg in his hand, and many footpaths are worn into the ground. Below, Meera makes one trip with a full basket."
line(8,112,312,112,{c:'dim'}); path('M10 60L32 36L54 60V110H10Z',{fill:'w'}); box(264,56,46,54,'shop',{fill:'y',size:14,r:2}); person(152,110,{who:'ravi',look:'l',run:true,mood:'dizzy',k:.72,pose:'give'}); ring(115,64,5,6.5,{fill:'w'}); for (let i=0;i<4;i++) arrow([190,46+i*16],[254,46+i*16],{c:'r',head:6}); for (let i=0;i<3;i++) arrow([106,82+i*9],[64,82+i*9],{c:'r',head:5}); text(88,30,'10 trips',{size:15,c:'r'}); line(8,214,312,214,{c:'dim'}); path('M10 162L32 138L54 162V212H10Z',{fill:'w'}); box(264,158,46,54,'shop',{fill:'y',size:14,r:2}); const m=person(152,212,{who:'meera',look:'l',walk:true,mood:'happy',k:.72,pose:'give'}); path('M112 162H134L130 178H116Z',{fill:'s'}); for (const x of [118,124,129]) ring(x,159,3.6,4.6,{fill:'w'}); arrow([254,184],[186,184],{c:'g'}); arrow([104,184],[62,184],{c:'g'}); text(88,136,'1 trip',{size:15,c:'g'})
```

::: why
A question to the database has two costs: the **work** of finding the rows, and the **trip** there and back. With an index, the work for one row is tiny. The trip does not get smaller, because it depends on distance and on every program in between that has to wake up. So a loop that makes a trip per row spends nearly all of its time travelling. It is hard to see in the code, because the trip hides inside an innocent function call.
:::

## A query inside a loop | 1 + N | a list, then a question per line

A page shows 100 books, each with its author.

```sql run file=books.sql
create table authors (id int primary key, name text not null);
create table books (
  id        int primary key,
  title     text not null,
  author_id int not null references authors (id)
);
insert into authors select n, 'author ' || n from generate_series(1, 40) n;
insert into books
select n, 'book ' || n, 1 + n % 40 from generate_series(1, 100) n;
```

To count the trips, we put a small counter around the pool. Each trip also waits one millisecond, as if the database were on another machine:

```go test file=db.go quiet hl=22-26
package main

import (
	"context"
	"database/sql"
	"os"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

type DB struct {
	*sql.DB
	trips int
}

func open() *DB {
	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		panic(err)
	}
	return &DB{DB: db}
}

func (d *DB) ask(ctx context.Context, q string, a ...any) (*sql.Rows, error) {
	d.trips++
	time.Sleep(time.Millisecond) // a pretended network
	return d.QueryContext(ctx, q, a...)
}

// each runs a query and calls do for every row.
func (d *DB) each(do func(*sql.Rows) error, q string, a ...any) error {
	rows, err := d.ask(context.Background(), q, a...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if err := do(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}
```

```go run vary type with=db.go,books.sql hl=16-20
type Book struct {
	Title, Author string
	AuthorID      int
}

db := open()
defer db.Close()
start := time.Now()
var books []Book
err := db.each(func(r *sql.Rows) error {
	var b Book
	err := r.Scan(&b.Title, &b.AuthorID)
	books = append(books, b)
	return err
}, `select title, author_id from books order by id`)

for i := range books {
	err = errors.Join(err, db.each(func(r *sql.Rows) error {
		return r.Scan(&books[i].Author)
	}, `select name from authors where id = $1`, books[i].AuthorID))
}
fmt.Println(books[0], err)
fmt.Println("trips:", db.trips, time.Since(start).Round(time.Millisecond))
```

101 trips for one page. On your laptop, where the database is next door, you would never notice.

## Let the database join | join | one question, one trip

```go run vary with=db.go,books.sql
type Book struct{ Title, Author string }

db := open()
defer db.Close()
start := time.Now()
var books []Book
err := db.each(func(r *sql.Rows) error {
	var b Book
	err := r.Scan(&b.Title, &b.Author)
	books = append(books, b)
	return err
}, `select b.title, a.name from books b
	join authors a on a.id = b.author_id order by b.id`)
fmt.Println(books[0], len(books), err)
fmt.Println("trips:", db.trips, time.Since(start).Round(time.Millisecond))
```

One trip, the same answer. This is the first choice when each line needs **one** thing from the other table.

## Or collect the ids, ask once | any($1) | two trips, however long the list

The other direction is harder: 40 authors, each with a **list** of books. A join would repeat the author on every line. Instead, collect the ids, ask for all of them at once, and sort the answers into a map:

```go run with=db.go,books.sql hl=5,13
db := open()
defer db.Close()
var ids []string
err := db.each(func(r *sql.Rows) error {
	ids = append(ids, "")
	return r.Scan(&ids[len(ids)-1])
}, `select id from authors where id <= 3 order by id`)

byAuthor := map[string][]string{}
err = errors.Join(err, db.each(func(r *sql.Rows) error {
	var author, title string
	err := r.Scan(&author, &title)
	byAuthor[author] = append(byAuthor[author], title)
	return err
}, `select author_id, title from books
	where author_id = any($1::int[]) order by id`,
	"{"+strings.Join(ids, ",")+"}"))
fmt.Println(byAuthor["1"], err)
fmt.Println("trips:", db.trips)
```

`x = any(array)` is true when `x` equals one of the elements. The array travels as **one** parameter, here in PostgreSQL's text form `{1,2,3}`. With the pgx driver you may also pass a Go slice such as `[]int{1, 2, 3}` directly.

## Find it before your users do | count trips | log how many per request

The code gives no sign, and each query alone looks quick in every report. So count, as our little `DB` does: put a counter into the [context](@context) of a request, and write its value into the [log line](@middleware). A page that makes 3 trips for 10 rows and 3 trips for 1000 rows is healthy. If the number grows with the list, you have found one.

::: trap One query that is too large
The opposite mistake: joining everything to save trips. A customer has 100 orders and 50 addresses, and one query joins both:

```sql run
select count(*) as rows_sent
from generate_series(1, 100) orders
cross join generate_series(1, 50) addresses;
```

Every order comes with every address: 5000 rows for 150 facts. Two lists that have nothing to do with each other belong in two queries.
:::

::: predict How long does it take?
A list shows 200 orders. For each, your code asks for the customer and for the number of items, one query each. A trip takes 2 milliseconds, and the work can be ignored. How long, and how long with three queries in total?
---
1 + 200 + 200 = 401 trips, so about 802 milliseconds. With three queries about 6. No index can repair this, because the time is not spent in the database.
:::

::: exercise Count without a loop
Show the first three authors with the number of their books, in **one** trip, and in such a way that an author without books shows 0.
---
```sql run with=books.sql
insert into authors values (0, 'author without books');
select a.name, count(b.id) as books
from authors a
left join books b on b.author_id = a.id
group by a.id, a.name
order by a.id
limit 3;
```

Counting belongs to the database. Fetching all books to take the `len` of a slice would send rows that nobody looks at.
:::

::: quiz Your page makes 101 queries of 1 ms each. A colleague proposes to run them in 101 goroutines. What is the best answer?
- [ ] Good: then the page takes 1 ms
- [ ] It cannot work, because a pool may be used by one goroutine only
- [x] It hides the problem, and takes 101 connections for one visitor
---
Goroutines would shorten the wait for one visitor, until the pool is empty and all of them stand in line. One question for 100 answers is less work for everybody.
:::
