---
title: "Query plans: ask how, then measure"
key: Plan
lead: For every query, the database compares several ways and takes the one it guesses to be cheapest. EXPLAIN shows you the way, the guess and the truth.
hook: "A route planner knows many roads and chooses before you start. It is as good as what it knows about the traffic."
roots: distance, change
links: "profiling: the same habit, measure before you change; indexes: the roads that the planner can choose; benchmarks: one run is not a measurement; latency: the numbers that your users feel"
terms: "query plan = the steps by which the database will find the rows; planner = the part of the database that chooses the plan; sequential scan = reading the whole table; index scan = walking through an index to the rows; statistics = a small summary of what the values in a table look like"
docs: "Using EXPLAIN | https://www.postgresql.org/docs/16/using-explain.html; Statistics used by the planner | https://www.postgresql.org/docs/16/planner-stats.html"
---
```scene alt="Mo looks at a map with two roads from A to B: a short one with a traffic jam and a longer free one. Mo marks the free one."
ground(204); person(50,202,{who:'mo',look:'r',pose:'point',mood:'think'}); box(104,40,206,140,'',{fill:'w',r:3}); ring(126,150,11,11,{fill:'y'}); text(126,155,'A',{size:15,free:true}); ring(288,68,11,11,{fill:'y'}); text(288,73,'B',{size:15,free:true}); path('M136 142L278 76',{c:'dim',dash:true}); for (const [x,y] of [[182,120],[198,112],[214,105],[230,97]]) box(x-6,y-5,12,8,'',{fill:'r',r:2}); path('M138 154Q250 176 288 80',{c:'g',sw:3.4}); text(196,82,'12 min',{size:14,free:true,c:'r'}); text(268,166,'7 min',{size:14,free:true,c:'g'}); text(206,196,'chosen before the start',{size:13,c:'soft'})
```

::: why
SQL says [what, not how](@sql-queries), so somebody has to decide how. For one question there may be ten ways with the same answer, and one of them can be a thousand times slower than another. The planner chooses before it has seen the rows, so it must **guess** how many there will be. When a query is slow, you do not have to guess as well: ask which way was taken, and where the guess was wrong.
:::

```sql run file=orders.sql
create table orders (
  id          int primary key,
  customer_id int  not null,
  status      text not null,
  note        text not null
);
insert into orders
select n, 1 + n % 5000, case when n % 100 = 0 then 'new' else 'done' end,
       repeat('x', 60)
from generate_series(1, 100000) n;
create index on orders (customer_id);
create index on orders (status);
vacuum analyze orders;
```

A hundred thousand orders, 5000 customers, and one order in a hundred is still new.

## Read a plan from the inside | read it | the innermost line runs first

`explain` shows the plan. `explain analyze` also **runs** the query and shows what happened.

```sql run vary with=orders.sql
explain analyze select * from orders where customer_id = 42;
```

In a chain like this one, the step furthest to the right runs first and hands its rows to the one above:

1. **Bitmap Index Scan**: find in the index where the rows of customer 42 lie.
2. **Bitmap Heap Scan**: visit those places in the table, in the order in which they lie on the disk. ("Heap" is PostgreSQL's word for the table itself.)

The other names you will meet often are **Index Scan** (index and table in turn), **Index Only Scan** (the index alone has the answer) and **Seq Scan** (the whole table).

## Two brackets: guess and truth | guess, truth | compare rows with rows

Each line has two brackets. The first is the **estimate**: `cost` in a unit of its own, where one page counts as 1 when pages are read one after the other, and `rows`. The second is what **happened**: `actual time` in milliseconds until the first row and until the last, and the real `rows`. If a step ran several times, `loops` says how often, and time and rows are the average of one loop.

Look at `rows` first. When guess and truth are close, the planner chose with good information. When the guess is 10 and the truth is 100,000, you have found the reason for a bad plan.

```sql run vary with=orders.sql
explain analyze select * from orders where note = 'hello';
```

"Rows Removed by Filter" is the other line to look for: 100,000 rows read, and nothing kept. That is work an index could save, if you ask this question often.

## When reading all is right | a big share | many rows wanted: no index

The same column, the same index, two values:

```sql run vary with=orders.sql
explain analyze select * from orders where status = 'new';
explain analyze select * from orders where status = 'done';
```

For 1 row in 100 the index is used. For 99 in 100 it is ignored, and that is not a mistake: jumping between index and table for nearly every row costs more than reading the table once from start to end. The planner knows the difference because it has statistics about which values are common.

## The planner must know the table | statistics | a sample, refreshed by ANALYZE

Those statistics come from a sample that `analyze` takes. PostgreSQL does this by itself in the background after many changes. Right after a big import it may not have happened yet:

```sql run
create table t (status text) with (autovacuum_enabled = off);
insert into t select 'done' from generate_series(1, 50000);
create index on t (status);
explain select * from t where status = 'new';
analyze t;
explain select * from t where status = 'new';
```

Before, the planner had only a rule of thumb and expected hundreds of rows. After looking at the data it expects 1, the smallest number it ever says. After a large import, run `analyze` yourself.

::: trap explain analyze does it
`analyze` in `explain analyze` means "run it and measure". It also runs a `delete`.

```sql run
create table t (id int);
insert into t values (1), (2), (3);
explain (analyze, costs off, timing off, summary off) delete from t;
select count(*) from t;
```

To look without doing, use plain `explain`, or put `begin;` before it and `rollback;` after it.
:::

::: predict Fast on your laptop
On your computer the table has 50 rows. You created an index, but `explain` shows a Seq Scan. Is the index broken?
---
No. Fifty rows fit in one page of 8 KB. Reading this one page is less work than opening an index page and then the same page anyway. Test plans with as many rows as you expect in real life. `generate_series` makes them in seconds.
:::

::: exercise Repair a slow query
For the table above, the query is `select id from orders where status = 'done' and customer_id = 42 order by id desc limit 10`. Look at its plan. Then find an index with which the database can walk directly to the ten rows, without a sort.
---
```sql run with=orders.sql
explain (costs off) select id from orders
where status = 'done' and customer_id = 42 order by id desc limit 10;

create index on orders (customer_id, status, id);
vacuum analyze orders;
explain (costs off) select id from orders
where status = 'done' and customer_id = 42 order by id desc limit 10;
```

First the columns with `=`, then the one of the `order by`. The plan is now an Index Only Scan backwards: no sort and no visit to the table. Here the old way had to sort only 20 rows, so it was fine too. Measure before you add an index for real.
:::

::: quiz A plan line says `rows=5` in the first bracket and `rows=80000` in the second. What do you do first?
- [x] Run `analyze` on the table and look again
- [ ] Delete the index, because it is wrong
- [ ] Add more memory to the server
---
The planner expected 5 rows and got 80,000, so it chose a way that is good for 5. Old statistics are the most common reason, and the cheapest to check.
:::
