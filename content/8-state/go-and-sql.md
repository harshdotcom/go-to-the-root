---
title: "Go and SQL: borrow a connection, give it back"
key: "sql.DB"
lead: The package database/sql is small. One value for the whole program, two ways to ask, and three habits that keep you out of trouble.
hook: "At the taxi stand you take a waiting car and give it back at the end of the ride. Nobody builds a new car for each passenger."
roots: distance, many, trust
links: "defer: the way to give things back on every path; context: a query stops when the visitor leaves; tcp: why a new connection is expensive; injection: more ways in which text becomes code"
terms: "driver = the package that speaks the language of one database; connection pool = open connections that wait to be used again; parameter = a value sent beside the SQL text, never inside it"
docs: "Accessing relational databases | https://go.dev/doc/database/; Managing connections | https://go.dev/doc/database/manage-connections; Avoiding SQL injection risk | https://go.dev/doc/database/sql-injection"
---
```scene alt="A taxi stand with three waiting cars. Meera gets one, and another car comes back empty to the stand."
ground(204); const car=(x,y,f,r)=>{ path(`M${x} ${y}V${y-18}H${x+10}L${x+20} ${y-34}H${x+44}L${x+54} ${y-18}H${x+68}V${y}Z`,{fill:f}); ring(x+16,y+1,7,7,{fill:'w'}); ring(x+52,y+1,7,7,{fill:'w'}); }; car(92,196,'y'); car(166,196,'y'); car(240,196,'y'); path('M116 180V168M190 180V168',{c:'dim',sw:1.4}); person(48,202,{who:'meera',look:'r',pose:'wave',mood:'happy'}); sign(286,150,'TAXI',{size:15,h:44,fill:'w'}); line(286,150,286,162); path('M112 112H236',{c:'g',dash:true}); path('M236 112L224 105M236 112L224 119',{c:'g'}); text(178,100,'back to the stand',{size:14,c:'soft'}); text(178,40,'a pool',{size:15})
```

::: why
Your program and the database are two programs, often on two machines. To talk, they need a TCP connection, then a login, and on the side of PostgreSQL a process of its own for each connection. That costs several round trips before the first question. So connections are opened once and kept, and each request borrows one for a moment. And because both sides exchange **text**, you have to keep your questions and the strangers' values strictly apart.
:::

## One DB for the whole program | the pool | sql.DB is many connections

```go test type file=db.go quiet hl=7,11
package main

import (
	"database/sql"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func open() *sql.DB {
	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		panic(err)
	}
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(10)
	return db
}
```

`database/sql` knows no database. The driver, here `pgx` for PostgreSQL, is imported only so that it registers its name, which is what the `_` means. `sql.Open` does not connect yet. It gives you a **pool**, safe for all goroutines at once. Make one in `main` and pass it on. Never open one per request.

The defaults are: any number of open connections, and 2 idle ones that are kept. Both are poor for a busy server. Set a limit, because PostgreSQL has one too, and all your servers together must stay below it.

The examples use these tables, together with `db.go`:

```sql run file=shop.sql
create table books (
  id    bigint generated always as identity primary key,
  title text not null,
  price int not null,
  note  text
);
insert into books (title, price, note) values
  ('Rivers', 300, null), ('Birds', 450, 'signed'), ('Go', 700, null);
```

## One row: QueryRow and Scan | one row | no row is an error of its own

```go run with=db.go,shop.sql hl=2-5
find := func(ctx context.Context, db *sql.DB, id int) (string, error) {
	var title string
	err := db.QueryRowContext(ctx,
		`select title from books where id = $1`, id).Scan(&title)
	if errors.Is(err, sql.ErrNoRows) {
		return "", fmt.Errorf("book %d: not found", id)
	}
	return title, err
}

db := open()
defer db.Close()
fmt.Println(find(context.Background(), db, 2))
fmt.Println(find(context.Background(), db, 9))
```

`Scan` copies the columns into your variables, in the order of the `select`. In a handler, pass `r.Context()`: when the visitor goes away, the query is stopped. For a change without an answer there is `db.ExecContext`.

## Many rows: loop, close, ask | many rows | defer Close, loop, rows.Err

```go run with=db.go,shop.sql hl=8,17
db := open()
defer db.Close()
rows, err := db.QueryContext(context.Background(),
	`select title, note from books where price < $1 order by id`, 500)
if err != nil {
	panic(err)
}
defer rows.Close()
for rows.Next() {
	var title string
	var note sql.Null[string]
	if err := rows.Scan(&title, &note); err != nil {
		panic(err)
	}
	fmt.Println(title, note.V, note.Valid)
}
fmt.Println("finished, error:", rows.Err())
```

Three habits:

1. `defer rows.Close()` right after the error check. Open rows hold a connection.
2. A column that may be NULL needs a place that can say so, `sql.Null[string]` or a pointer. Scanning NULL into a plain `string` is an error.
3. `rows.Err()` after the loop. The loop also ends when the cable breaks, and then you have half a list that looks like a whole one.

## Values travel beside the text | $1 | never build SQL from strings

```go run with=db.go,shop.sql hl=6,8
db := open()
defer db.Close()
ctx := context.Background()
input := "x' or 'a' = 'a" // typed by a stranger
var n int
bad := "select count(*) from books where title = '" + input + "'"
db.QueryRowContext(ctx, bad).Scan(&n)
fmt.Println(bad, "->", n)
db.QueryRowContext(ctx,
	"select count(*) from books where title = $1", input).Scan(&n)
fmt.Println("with $1 ->", n)
```

In the first query, the stranger's quote ends your string, and the rest becomes part of the question: all books. With `$1`, the text and the value are sent separately. The database has understood the question before it looks at the value, so a value can never become code. PostgreSQL writes `$1`, `$2`. Some other databases write `?`.

::: trap The connection that never came back
One connection is allowed, and somebody forgot `rows.Close()`:

```go run with=db.go,shop.sql hl=5
db := open()
defer db.Close()
db.SetMaxOpenConns(1)
rows, _ := db.QueryContext(context.Background(), `select id from books`)
rows.Next() // read one row and leave it open

ctx, cancel := context.WithTimeout(context.Background(), time.Second)
defer cancel()
var n int
err := db.QueryRowContext(ctx, `select count(*) from books`).Scan(&n)
fmt.Println(err)
fmt.Println("in use:", db.Stats().InUse, "waited:", db.Stats().WaitCount)
```

The database is fine and idle, and your program stands still. With ten connections it takes ten such mistakes, so it happens in production and not on your desk. Watch `db.Stats()`, and always `defer rows.Close()`.
:::

::: predict What is printed?
```go run with=db.go,shop.sql
db := open()
defer db.Close()
res, err := db.ExecContext(context.Background(),
	`update books set price = 1 where id = $1`, 99)
if err != nil {
	panic(err)
}
n, _ := res.RowsAffected()
fmt.Println(err, n)
```
---
No error and 0 rows. Changing nothing is a perfectly good update for the database. If "no such book" matters to you, look at `RowsAffected`.
:::

::: exercise Add a book, get its id
Write `add(ctx, db, title, price) (int64, error)`. Let PostgreSQL give back the new id with `returning id`.
---
```go run with=db.go,shop.sql
func add(ctx context.Context, db *sql.DB, t string, p int) (int64, error) {
	var id int64
	err := db.QueryRowContext(ctx,
		`insert into books (title, price) values ($1, $2) returning id`,
		t, p).Scan(&id)
	return id, err
}

db := open()
defer db.Close()
fmt.Println(add(context.Background(), db, "Clouds", 250))
```

An `insert ... returning` gives a row, so it needs `QueryRowContext`, not `ExecContext`. `LastInsertId`, which you find in many examples, does not work with PostgreSQL.
:::

::: quiz How many times should your server call `sql.Open` for one database?
- [x] Once, when it starts
- [ ] Once per request, with a `defer db.Close()`
- [ ] Once per goroutine, because a connection cannot be shared
---
`sql.DB` is the pool, not a connection. It hands out connections to all goroutines. One pool per request would mean a new login for every visitor.
:::
