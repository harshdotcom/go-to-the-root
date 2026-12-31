---
title: "SQL: describe the answer, not the way"
key: SQL
lead: In Go you say how to walk through the data. In SQL you say what the answer looks like, and the database finds a way. Think in whole sets of rows, not in loops.
hook: "Tell the shopkeeper what you want in the basket. You do not tell them which way to walk through the shop."
roots: distance, truth
links: "maps: group by does what you would do with a map of totals; tables-keys: a join follows the thread of a foreign key; go-and-sql: how the rows reach your program; query-plans: see which way the database chose"
terms: "query = a question to the database; join = putting rows of two tables side by side where a condition holds; aggregate = one value made from many rows, such as count or sum; declarative = saying what you want, not how to get it"
docs: "SELECT | https://www.postgresql.org/docs/16/sql-select.html; Comparison operators and NULL | https://www.postgresql.org/docs/16/functions-comparison.html"
---
```scene alt="Zoya hands Mo a list: apples, red, under 10. Mo, behind the counter, thinks of a path through the shelves on his own."
ground(204); person(44,202,{who:'zoya',look:'r',pose:'give',mood:'happy'}); paper(76,102,68,74,'apples\nred\n< 10',{size:13}); line(150,150,214,150,{sw:3}); line(158,150,158,204); line(206,150,206,204); person(240,202,{who:'mo',look:'l',pose:'think',mood:'think'}); thought(196,4,118,66,'',[238,84]); path('M214 52H232V30H252V52H272V28H290',{c:'g',dash:true}); path('M290 28L282 24M290 28L284 35',{c:'g'}); text(108,92,'what',{size:15}); text(178,36,'how',{size:15,c:'soft'})
```

::: why
The rows are on the database's machine, and your program is somewhere else. If you fetch all of them and filter in a loop, millions of rows travel so that you can throw most of them away. It is cheaper to send the question to the data. And the right way to find the answer changes as the tables grow, so the question should not contain the way. That is why SQL describes only the result.
:::

All examples use this small shop:

```sql run file=shop.sql
create table customers (id int primary key, name text not null, city text);
create table orders (
  id int primary key,
  customer_id int not null references customers (id),
  total int not null
);
insert into customers values
  (1, 'Asha', 'Pune'), (2, 'Ravi', 'Delhi'), (3, 'Meera', null);
insert into orders values
  (1, 1, 500), (2, 1, 300), (3, 2, 200), (4, 1, 50);
```

## Which rows, which columns | a sieve | where picks rows, select picks columns

```sql run with=shop.sql
select id, total
from orders
where total >= 200
order by total desc
limit 2;
```

Read it as a description: from the orders, those of at least 200, the largest first, two of them, and of each its id and total. Without `order by`, the rows come in **any** order, and tomorrow in another one.

## Two tables side by side | join | rows that belong together

`join ... on` puts next to each order the customer whose id fits.

```sql run with=shop.sql
select o.id, c.name, o.total
from orders o
join customers c on c.id = o.customer_id
order by o.id;
```

`o` and `c` are short names for the tables. Meera is missing, because no order fits her. A **left join** keeps every row of the left table and fills the gap with NULL:

```sql run with=shop.sql
select c.name, o.id as order_id
from customers c
left join orders o on o.customer_id = c.id
order by c.name, o.id;
```

## One row per group | group by | many rows become one line each

In Go you would make a map from customer to total and loop. In SQL you name the group:

```sql run with=shop.sql hl=1,4-5
select c.name, count(*) as orders, sum(o.total) as spent
from orders o
join customers c on c.id = o.customer_id
group by c.name
having sum(o.total) > 100
order by spent desc;
```

After `group by`, one output row stands for many. So `select` may only name what is the same in the whole group, or an **aggregate** such as `count`, `sum`, `max`. (Real names are not unique. In a real shop, group by `c.id, c.name`.)

## Not read from top to bottom | the order | from, where, group, having, select

You write `select` first, but it is worked out late:

```scene w=640 h=150 alt="Six stations in a row: from and join, where, group by, having, select, order by and limit. Rows go in on the left, the answer comes out on the right."
const s=[['from\njoin','w'],['where','y'],['group by','w'],['having','y'],['select','w'],['order by\nlimit','w']]; s.forEach(([t,f],i)=>{ box(14+i*104,40,88,54,t,{fill:f,size:14}); if(i<5) arrow([103+i*104,67],[116+i*104,67],{head:6}); }); text(110+52,118,'throws rows away',{size:13,c:'soft'}); text(326+44,118,'throws groups away',{size:13,c:'soft'}); text(530,118,'names are made here',{size:13,c:'soft'})
```

This explains two messages that you will meet sooner or later:

```sql run error with=shop.sql
select total * 2 as doubled from orders where doubled > 500;
select customer_id from orders where sum(total) > 100 group by customer_id;
```

`doubled` does not exist yet when `where` runs. And `where` looks at single rows, before there are groups, so a condition on a sum belongs in `having`. (This is the order of the meaning. The database may work in another order if the answer stays the same.)

::: trap NULL is not equal to anything
Who does **not** live in Pune? Ravi, and Meera, whose city is unknown?

```sql run with=shop.sql
select name from customers where city <> 'Pune';
select name from customers where city = null;
select name from customers where city is distinct from 'Pune';
```

NULL means "not known". Is an unknown city different from Pune? The answer is not true but NULL, and `where` keeps only true. So Meera falls out without a word, and `= null` never finds anyone. Ask with `is null`, `is not null`, or `is distinct from`.
:::

::: predict How many orders has Meera?
```sql run with=shop.sql
select c.name, count(*) as a, count(o.id) as b
from customers c
left join orders o on o.customer_id = c.id
group by c.name
order by c.name;
```
---
`count(*)` counts rows, and the left join made one row for Meera, with an empty order. `count(o.id)` counts the values that are not NULL, and there are none. With a left join you nearly always want the second.
:::

::: exercise Spent, also when nothing
List **all** customers with the sum of their orders, the highest first. Someone without orders shows 0. Hint: `coalesce(x, 0)` gives 0 when `x` is NULL.
---
```sql run with=shop.sql
select c.name, coalesce(sum(o.total), 0) as spent
from customers c
left join orders o on o.customer_id = c.id
group by c.id, c.name
order by spent desc;
```

The sum of no rows is NULL, not 0. That surprises Go as well: scanning it into an `int` is an error.
:::

::: quiz You want the cities that have more than 10 customers. Where does "more than 10" go?
- [ ] In `where`, because it is a condition
- [ ] In `select`, because it uses `count`
- [x] In `having`, because it is a condition on a group
---
`where` runs before the groups exist and sees one customer at a time. `having` runs after `group by` and sees each city with its count.
:::
