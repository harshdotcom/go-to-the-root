---
title: "Indexes: a sorted copy with addresses"
key: Index
lead: "An index is what stands at the end of a book: the words in order, and the page of each. It turns reading everything into a few steps, and you pay for it on every write."
hook: "Nobody reads 400 pages to find the word lighthouse. You open the last pages, where the words stand in order."
roots: distance, bytes
links: "slices: binary search works on a sorted slice for the same reason; maps: a map finds one key, but it has no order; query-plans: see whether the index is used; pagination: the bookmark is a place in an index"
terms: "index = a sorted copy of some columns, with the place of each row; B-tree = a sorted tree of pages in which each page points to hundreds of others; page = the 8 KB block in which PostgreSQL reads and writes; selective = a condition that fits only a few rows"
docs: "Multicolumn Indexes | https://www.postgresql.org/docs/16/indexes-multicolumn.html; B-Tree implementation | https://www.postgresql.org/docs/16/btree-implementation.html"
---
```scene alt="Kabir at a thick book opened at the end. The last page lists words in order with page numbers: lamp 12, lighthouse 214, lion 88. A bookmark ribbon leads into the middle of the book."
ground(204); person(48,202,{who:'kabir',look:'r',pose:'point',mood:'happy'}); path('M104 186L112 74Q160 60 204 78Q248 60 300 74L308 186Q250 172 206 188Q160 172 104 186Z',{fill:'w'}); line(204,78,206,188); for (let i=0;i<5;i++) line(222,98+i*16,288-(i%2)*10,96+i*16,{c:'dim'}); path('M116 103H200V123H116Z',{fill:'y',c:'dim'}); text(120,94,'lamp',{size:14,anchor:'start',free:true}); text(120,118,'lighthouse',{size:14,anchor:'start',free:true}); text(120,142,'lion',{size:14,anchor:'start',free:true}); text(200,94,'12',{size:13,anchor:'end',mono:true,free:true}); text(200,142,'88',{size:13,anchor:'end',mono:true,free:true}); path('M196 62Q230 26 262 58',{c:'g'}); path('M262 58L260 48M262 58L252 55',{c:'g'}); text(230,28,'page 214',{size:14,c:'g'})
```

::: why
Rows lie in a table in no useful order, so finding one means looking at all of them. Work that grows with the data is a promise of trouble: it is fine on your laptop and stands still two years later. But in a **sorted** list you can throw away half with each look. A million becomes one in 20 steps. A table can be sorted in only one way, and you search by email, by date and by name. So you keep small sorted copies beside it, one for each kind of question.
:::

## A sorted copy with addresses | a sorted copy | the value, and where its row lies

```sql run file=people.sql hl=5
create table people (id int, city text, name text);
insert into people
select n, 'city' || n % 100, 'name' || n
from generate_series(1, 200000) n;
create index people_name on people (name);
vacuum analyze people; -- let PostgreSQL look at the new table

explain (costs off) select * from people where name = 'name777';
explain (costs off) select * from people where id = 777;
```

`explain` asks PostgreSQL how it **would** find the rows. By name it uses the index. For the id there is none, so it reads the whole table, a "Seq Scan" (sequential). Your query does not mention the index, and its answer is the same with it and without it. Only the way changes. A primary key and a `unique` rule bring an index of their own.

## Why a few steps are enough | a B-tree | each step chooses one of hundreds

A disk hands out whole pages, 8 KB each in PostgreSQL. It would be a waste to look at one value per page. So a page of the index holds hundreds of sorted values, each with the address of the next page to open. That is a **B-tree**.

```scene w=640 h=230 alt="A tree of three levels. One root page at the top, a row of pages below, and many leaf pages at the bottom that point to rows of the table. One path is marked." cap="Root, middle, leaf, row. Only one page per level is opened."
cells(230,16,['1','400k',['700k','y']],{cw:60,h:30,size:13}); text(130,36,'root',{size:14,c:'soft'}); const m=[60,250,440]; m.forEach((x,i)=>cells(x,84,i===2?['700k',['775k','y'],'800k']:['..','..','..'],{cw:50,h:30,size:12.5})); arrow([260,48],[140,82],{c:'dim'}); arrow([320,48],[326,82],{c:'dim'}); arrow([380,48],[500,82],{sw:3}); [30,140,250,360,470].forEach((x,i)=>cells(x,152,i===4?['777776',['777777','y']]:['..','..'],{cw:i===4?70:45,h:30,size:12.5})); arrow([515,116],[570,150],{sw:3}); arrow([575,184],[575,206],{c:'g'}); text(566,222,'the row',{size:14,c:'g',anchor:'end'}); text(200,206,'leaves: sorted, linked from left to right',{size:13,c:'soft'})
```

If one page points to 300 others, two levels reach 300 times 300, which is 90,000, and three levels reach 27 million. Go can do the sum, for halving and for a wide tree:

```go run
steps := func(rows, ways int) (n int) {
	for reach := 1; reach < rows; reach *= ways {
		n++
	}
	return n
}
for _, rows := range []int{1_000, 1_000_000, 1_000_000_000} {
	fmt.Println(rows, "halving:", steps(rows, 2), "B-tree:", steps(rows, 300))
}
```

A thousand times more rows cost one or two more steps. And because the leaves are sorted, a B-tree also answers "between", "greater than" and `order by`.

::: sim btree How many steps?
Choose how many rows there are, and compare reading them all with walking down the tree.
:::

## Two columns: the order matters | left first | sorted by a, then by b

An index on `(city, name)` is sorted like a phone book: by city, and inside a city by name.

```sql run with=people.sql hl=1
create index people_city_name on people (city, name);
drop index people_name;
explain (costs off) select * from people
where city = 'city7' and name = 'name107';
explain (costs off) select * from people
where city = 'city7' order by name limit 5;
explain (costs off) select * from people where name = 'name107';
```

The first two are fast: one stretch of the phone book. The third knows only the name. It could stand under any of the hundred cities, so PostgreSQL 16 reads the whole table. (Version 18 learned to jump from city to city. That helps when the first column has few different values.) Put the columns that you compare with `=` first, then the one that you sort by or compare with `<`.

## The price: every write | the price | each new row goes into every index

```sql run with=people.sql
create index on people (city);
create index on people (city, name);
select pg_size_pretty(pg_table_size('people'))   as the_table,
       pg_size_pretty(pg_indexes_size('people')) as its_indexes;
```

Each new row must find its place in **every** index, and all of them take room on the disk and in memory. So do not index each column to be safe. Make an index for a question that you really ask often, and remove the ones that nobody uses.

::: trap The index is on the column, not on what you do with it
```sql run with=people.sql
explain (costs off) select * from people where lower(name) = 'name777';
explain (costs off) select * from people where name like '%777';
```

The copy is sorted by `name`. It is not sorted by `lower(name)`, and not by the **end** of the name: in a phone book you cannot look up everyone whose name ends in "a". ("Gather" and "Parallel" mean that a second process helps with the reading. It is still the whole table.) For the first query there is a cure, an index on the expression: `create index on people (lower(name))`.
:::

::: predict Will it help?
A table of a million users has a column `active`, which is true for 97 of 100 rows. You create an index on `active` and ask `where active`. Does the database use it?
---
Most likely not. It would go through the index and then fetch nearly every row anyway, one by one. Reading the table from start to end is less work. An index pays when the condition is **selective**, when it leaves few rows. For `where not active` it can help. The [next lesson](@query-plans) shows how to see this.
:::

::: exercise Choose the index
A page shows the 20 newest orders of one customer: `where customer_id = $1 order by created_at desc limit 20`. Which index fits best, and why not two separate ones?
---
```sql run
create table orders (
  id int primary key, customer_id int, created_at timestamptz
);
insert into orders
select n, n % 1000, timestamptz '2027-01-01' + n * interval '1 minute'
from generate_series(1, 100000) n;
create index on orders (customer_id, created_at);
vacuum analyze orders;
explain (costs off)
select * from orders where customer_id = 7 order by created_at desc limit 20;
```

One index on `(customer_id, created_at)`. The orders of customer 7 stand together and already sorted by time, so the database walks backwards over 20 entries and stops. With two separate ones it would have to fetch all orders of this customer and sort them.
:::

::: quiz A table grows from one million to a billion rows. What happens to a search for one key in a B-tree?
- [ ] It takes a thousand times as many steps
- [x] It takes one or two steps more
- [ ] It stays exactly the same for ever
---
Each level multiplies the reach by hundreds. A thousand times more rows need only a level or two more. That is why databases can be large and still quick.
:::
