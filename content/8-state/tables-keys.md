---
title: "Tables and keys: every fact once"
key: Table
lead: "A table is a promise about every row in it. Say what may never be wrong, and the database refuses it for you, whoever is writing."
hook: "If a friend's phone number stands on ten notes around the house, you will change nine of them. Write it on one card, and let the notes say whose."
roots: truth, change
links: "structs: a row has named, typed fields too, but a struct cannot refuse a value; validation: the first check, for good messages; transactions: rules are checked for the whole group of changes; sharding: what gets harder when tables live on several machines"
terms: "table = rows that all have the same columns; schema = the description of the tables and their rules; primary key = the column, or the group of columns, that identifies a row; foreign key = a column that must hold the key of an existing row in another table; constraint = a rule that the database enforces; NULL = no value is known here"
docs: "Constraints | https://www.postgresql.org/docs/16/ddl-constraints.html; Data Types | https://www.postgresql.org/docs/16/datatype.html"
---
```scene alt="Tara stands among many paper notes that all carry a phone number, and one of them is different. On the right is one single card in a box, with threads leading to it."
ground(204); const n=[[10,20,'555-01','w'],[74,10,'555-01','w'],[8,70,'555-10','r'],[116,56,'555-01','w'],[104,104,'555-01','w']]; for (const [x,y,t,f] of n) box(x,y,56,26,t,{fill:f,size:12.5,mono:true,r:1}); person(74,202,{who:'tara',look:'r',mood:'dizzy',k:.9}); line(176,20,176,204,{c:'dim',dash:true}); const b=box(200,140,104,44,'Ravi 555-01',{fill:'y',size:14,r:2}); line(212,184,212,204); line(292,184,292,204); for (const [x,y] of [[190,30],[240,52],[282,22]]) { box(x,y,34,24,'Ravi',{fill:'w',size:12.5,r:1}); arrow([x+17,y+26],[252+(x-240)*.35,136],{c:'g'}); }
```

::: why
Programs come and go, and data stays. Over the years, three versions of your server, a script by a colleague and somebody's quick repair by hand will all write to the same tables. Each of them may have a bug. The only place where **all** writes pass is the database itself. So the rules that must never be broken belong there, and not only into the code that you like best today.
:::

## Rows with typed columns | a table | each column has a type and a meaning

```sql run file=shop.sql
create table customers (
  id    bigint generated always as identity primary key,
  email text not null unique,
  name  text not null
);

create table orders (
  id          bigint generated always as identity primary key,
  customer_id bigint not null references customers (id),
  total_paise int not null check (total_paise >= 0),
  created_at  timestamptz not null default now()
);

insert into customers (email, name) values
  ('asha@example.com', 'Asha'), ('ravi@example.com', 'Ravi');
insert into orders (customer_id, total_paise) values (1, 55000), (1, 1200);
select id, email, name from customers;
```

The types carry a lot: `bigint` is a whole number of 64 bits, `text` is a string of any length, `timestamptz` is a moment in time. Store money in whole paise, or as `numeric`, never as a floating point number. `generated always as identity` lets the database hand out the ids.

## The database says no | refuse | not null, unique, check

A **constraint** is a rule that every row must pass. Three wrong rows, three refusals:

```sql run error with=shop.sql
insert into customers (email) values ('om@example.com');
insert into customers (email, name) values ('asha@example.com', 'A.');
insert into orders (customer_id, total_paise) values (1, -5);
```

- `not null`: there has to be a value.
- `unique`: no two rows may have the same. This holds even when two servers write at the same moment, which no check in your code can promise.
- `check`: any condition about the row.

[Validation](@validation) in your program is still useful, because it speaks to people. The constraint is there for the day when the validation has a hole.

## Who is it, and whose is it? | two keys | primary: this row. foreign: that row

The **primary key** names one row for ever. A number without meaning is a good choice: people change their email and their name, and then nothing that points to them breaks. A **foreign key** is a column that holds the primary key of another table, and the database keeps the thread from breaking at either end:

```sql run error with=shop.sql
insert into orders (customer_id, total_paise) values (99, 100);
delete from customers where id = 1;
```

There is no customer 99, and customer 1 cannot vanish while orders point to it. If you want something else, say it: `on delete cascade` removes the orders too, `on delete set null` cuts the thread. The default, to refuse, is the careful one.

```scene w=640 h=200 alt="Two tables. In orders, the column customer_id holds 1, 1 and 2, and arrows lead to the rows of customers." cap="The order does not repeat Asha's email. It says whose order it is."
text(120,24,'customers',{size:15}); cells(20,36,['id','email'],{cw:100,h:28,fill:'s',size:13}); cells(20,64,['1','asha@..'],{cw:100,h:34,size:13,fill:'y'}); cells(20,98,['2','ravi@..'],{cw:100,h:34,size:13}); text(480,24,'orders',{size:15}); cells(360,36,['customer_id','id','total'],{cw:88,h:28,fill:'s',size:12}); cells(360,64,[['1','y'],'7','55000'],{cw:88,h:34,size:13}); cells(360,98,[['1','y'],'8','1200'],{cw:88,h:34,size:13}); cells(360,132,['2','9','300'],{cw:88,h:34,size:13}); arrow([356,80],[224,78],{c:'g'}); arrow([356,114],[224,88],{c:'g'}); arrow([356,149],[224,116],{c:'g'})
```

## Every fact in one place | once | change it once, right everywhere

Suppose each order also stored the customer's email. When Asha changes it, you must find all copies, and a crash in the middle leaves two truths. Ask of each column: **what is this a fact about?** An email is a fact about a customer, so it stands in `customers`, once.

But look twice before you call something a copy. The price of a book is a fact about the book. The price **at which it was sold** is a fact about the order, and it must not change next year. Two facts, two places.

::: trap NULL slips through
NULL means "not known", and a rule that cannot be answered counts as passed.

```sql run
create table t (
  price int check (price > 0),
  code  text unique
);
insert into t values (null, null), (null, null);
select count(*) from t;
```

No price, no code, twice, and no complaint. Write `not null` on every column unless you can say what a missing value would mean.
:::

::: predict What does the database say?
```sql run error
create table seats (
  show int,
  seat text,
  who  text not null,
  primary key (show, seat)
);
insert into seats values (1, 'A1', 'Asha');
insert into seats values (2, 'A1', 'Ravi');
insert into seats values (1, 'A1', 'Om');
select show, seat, who from seats;
```
---
The key has two columns, so the **pair** must be unique. Seat A1 can be sold for show 1 and for show 2, but not twice for the same show. One line in the schema, and no seat is ever sold to two people.
:::

::: exercise Books and authors
A book can have several authors, and an author can write several books. Design the tables. No name may stand in two places, and the same author must not be listed twice for one book.
---
```sql run
create table authors (
  id   bigint generated always as identity primary key,
  name text not null
);
create table books (
  id    bigint generated always as identity primary key,
  title text not null
);
create table book_authors (
  book_id   bigint not null references books (id) on delete cascade,
  author_id bigint not null references authors (id),
  primary key (book_id, author_id)
);
```

"Who wrote what" is a fact about a **pair**, so it gets a table of its own, with a key of two columns.
:::

::: quiz Your Go code checks that an email is new before it inserts the customer. Is `unique` still needed?
- [ ] No, that would check the same thing twice
- [ ] Only if other programs write to the table
- [x] Yes, because two requests can both check before either inserts
---
Between your check and your insert, time passes, and another goroutine or another server can be in the same place. Only the database sees both writes. Let it decide, and turn its error into a friendly 409.
:::
