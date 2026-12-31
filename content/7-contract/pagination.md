---
title: "Pagination: a bookmark beats counting"
key: Cursor
lead: "Never send a whole table. Send a page, and a way to ask for the next one. Counting from the start is slow and goes wrong when the list moves. A bookmark does neither."
hook: "To go on reading, you can count 200 pages from the front, or open the book at the bookmark."
roots: distance, many
links: "validation: the page size needs an upper limit; iterators: a client can hide the pages behind one loop; indexes: why jumping to the bookmark is fast; resources: a collection is a resource, and a page is a view of it"
terms: "pagination = sending a long list in pieces; offset = how many rows to skip from the start; cursor = a value that marks the last row the client has seen; opaque = not meant to be read or changed by the one who carries it"
docs: "LIMIT and OFFSET | https://www.postgresql.org/docs/16/queries-limit.html; Row-wise comparison | https://www.postgresql.org/docs/16/functions-comparisons.html#ROW-WISE-COMPARISON"
---
```scene alt="Om counts pages of a thick book from the front, tired. Beside him Meera opens the same book at a yellow bookmark, happy."
ground(204); const o=person(46,202,{who:'om',look:'r',mood:'dizzy',hr:[82,146]}); line(74,172,142,172,{sw:3}); line(84,172,84,204); line(132,172,132,204); path('M78 168V130Q93 122 108 130Q123 122 138 130V168Q123 160 108 168Q93 160 78 168Z M108 130V168',{fill:'w'}); text(72,96,'197, 198, 199...',{size:14}); line(158,60,158,204,{c:'dim',dash:true}); person(286,202,{who:'meera',look:'l',mood:'happy',hr:[250,146]}); line(180,172,248,172,{sw:3}); line(190,172,190,204); line(238,172,238,204); path('M184 168V130Q199 122 214 130Q229 122 244 130V168Q229 160 214 168Q199 160 184 168Z M214 130V168',{fill:'w'}); path('M222 127V152L227 146L232 152V126Z',{fill:'y'}); text(212,96,'here!',{size:14})
```

::: why
A list grows, and nobody tells you when. The page that shows all orders works with fifty of them, and with five million it fills the memory of the server, the cable and the phone. So a list must be cut into pieces from the first day. But while a client walks through the pieces, other people add and remove rows. The way you say "the next piece" decides whether the walk still works.
:::

The examples here speak to a database in SQL. You will learn SQL properly [soon](@sql-queries). For now, read it as English: `order by` sorts, `limit 3` stops after three rows.

## Always a limit | a limit | a default, and a maximum

`GET /orders?limit=50` lets the client choose. Your server decides what is allowed: a default when nothing is given, and a maximum when too much is asked.

```go run type
func pageSize(s string) int {
	n, err := strconv.Atoi(s)
	if err != nil || n < 1 {
		return 20
	}
	return min(n, 100)
}

fmt.Println(pageSize(""), pageSize("50"), pageSize("1000000"))
```

## Counting goes wrong | offset | slow, and it slips when rows move

`offset 3` means: skip three, then give me the next. Asha reads the newest orders, three at a time. Between her two requests, order 7 comes in.

```sql run
create table orders (id int primary key, created_at timestamptz not null);
insert into orders
select n, timestamptz '2027-01-04 10:00+00' + n * interval '1 minute'
from generate_series(1, 6) n;

select id from orders order by created_at desc, id desc limit 3;
insert into orders values (7, '2027-01-04 10:07+00');
select id from orders order by created_at desc, id desc limit 3 offset 3;
```

Order 4 stands on both pages, because everything moved down by one. When an order from the first page is deleted instead, everything moves up, and one order is never shown at all.

It is also slow. To skip rows, the database still has to walk over them. Here it reports how many rows it touched to deliver three:

```sql run file=big.sql
create table orders (id int primary key, created_at timestamptz not null);
insert into orders
select n, timestamptz '2027-01-01' + n * interval '1 second'
from generate_series(1, 200000) n;
create index on orders (created_at, id);
vacuum analyze orders; -- let PostgreSQL look at the new table

explain (analyze, costs off, timing off, summary off)
select id from orders order by created_at, id limit 3 offset 150000;
```

Read `rows=150003` in the last line. Page 1 is quick, page 50,000 is not.

## Ask from the last one seen | cursor | give me what comes after this

A **cursor** says where the client stopped: the time and the id of the last row. The id is needed because two orders can have the same time, and the order must be unique.

```sql run with=big.sql hl=3
explain (analyze, costs off, timing off, summary off)
select id from orders
where (created_at, id) > ('2027-01-02 17:40:00+00', 150000)
order by created_at, id limit 3;
```

Three rows for three rows, on every page. The comparison `(a, b) > (x, y)` works like words in a dictionary: first by `a`, and only when those are equal by `b`. For the newest first, sort by `created_at desc, id desc` and compare with `<`. New rows do not move the bookmark. The price: a client can go to the next page, but not jump to page 37.

```scene w=640 h=190 alt="Two rows of eight boxes. Above, an arrow walks over six boxes before it reaches the wanted two. Below, a bookmark points directly in front of the wanted two." cap="Above, offset walks over everything it skips. Below, the cursor starts at the right place."
text(20,30,'offset 6',{anchor:'start',mono:true,size:14}); cells(150,38,['1','2','3','4','5','6',['7','y'],['8','y']],{cw:56,h:32}); for (let i=0;i<6;i++) arrow([152+i*56+4,30],[152+i*56+50,30],{bend:-.25,c:'r',head:6}); text(20,122,'after 6',{anchor:'start',mono:true,size:14}); cells(150,130,['1','2','3','4','5','6',['7','y'],['8','y']],{cw:56,h:32}); path('M479 108V134L486 127L493 134V108Z',{fill:'y'}); arrow([500,116],[560,116],{c:'g'}); text(76,60,'6 steps for nothing',{size:13,c:'r'}); text(76,152,'0 steps',{size:13,c:'g'})
```

## A closed envelope | opaque | the client carries it, only you read it

If a client sees `?after_time=...&after_id=...`, somebody will build such addresses by hand, and then you can never change them. Pack the values into one string that has no meaning outside:

```go run type
type cursor struct {
	Time time.Time `json:"t"`
	ID   int64     `json:"id"`
}

func (c cursor) String() string {
	b, _ := json.Marshal(c)
	return base64.RawURLEncoding.EncodeToString(b)
}

func parseCursor(s string) (c cursor, err error) {
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return c, err
	}
	return c, json.Unmarshal(b, &c)
}

last := cursor{time.Date(2027, 1, 4, 10, 4, 0, 0, time.UTC), 4}
fmt.Println("next:", last)
fmt.Println(parseCursor(last.String()))
_, err := parseCursor("hand made")
fmt.Println(err)
```

The answer carries it along: `{"orders": [...], "next": "eyJ0..."}`. No `next` means the end. This is packing, not a lock: anyone can unpack base64. A cursor is input like any other, so [parse it](@validation) and answer 400 if it is broken.

::: trap Sorting by time alone
`where created_at > $1` looks enough. Then a sale starts and three orders arrive in the same moment:

```sql run
create table orders (id int primary key, created_at timestamptz not null);
insert into orders values
  (1, '2027-01-04 10:00+00'),
  (2, '2027-01-04 10:00+00'),
  (3, '2027-01-04 10:00+00');
select id from orders order by created_at, id limit 2;
select id from orders where created_at > '2027-01-04 10:00+00'
order by created_at, id limit 2;
```

Order 3 is lost: it is not **after** ten o'clock, it is at ten o'clock. Always add something unique at the end of the sort.
:::

::: predict What is the next page?
The rows are sorted by `(score, id)`: (5, 2), (5, 9), (7, 1), (7, 4). The client has seen the first two. Which rows match `(score, id) > (5, 9)`?
---
(7, 1) and (7, 4). For 7 the comparison is over at the first value: 7 is more than 5, so the small id 1 does not matter. Comparing the two columns one by one, `score > 5 and id > 9`, would find nothing.
:::

::: exercise Is there more?
Without a second question to the database, how does the server know whether to send a `next`? Write `cut(rows []int, limit int) (page []int, more bool)` and say how many rows you ask the database for.
---
```go run
func cut(rows []int, limit int) (page []int, more bool) {
	if len(rows) > limit {
		return rows[:limit], true
	}
	return rows, false
}

fmt.Println(cut([]int{1, 2, 3, 4}, 3)) // asked for limit+1 rows
fmt.Println(cut([]int{1, 2, 3}, 3))
```

Ask for one row more than you show. If it comes, there is a next page. Do not send that extra row: it will be the first on the next page.
:::

::: quiz A feed shows the newest posts first, and many arrive every second. Why does `offset` show some posts twice?
- [ ] Because the database returns rows in random order
- [ ] Because the pages overlap by one row by design
- [x] Because new posts at the top push old ones onto the next page
---
Offset counts from the top, and the top has moved since the last request. A cursor starts from a post, and that post stays where it is.
:::
