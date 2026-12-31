---
title: "Isolation: when two people change the same row"
key: Isolation
lead: A transaction is not alone. While you think about a number you have read, somebody else can change it. Know what you see, and lock or compare before you write.
hook: "Both read 'one seat left' on the board. Both turn round, and both write a ticket."
roots: many, truth
links: "data-races: the same accident inside one program; mutex: the cure inside one program, where for update is the cure for many; transactions: all or nothing says nothing about two at once; consistency: what happens when there are several copies"
terms: "isolation = how much two transactions notice of each other; lost update = a change that is overwritten by someone who had read the old value; read committed = each statement sees what was committed when it began; serializable = the result is the same as if the transactions had run one after the other; deadlock = two wait for each other, for ever"
docs: "Transaction Isolation | https://www.postgresql.org/docs/16/transaction-iso.html; Explicit Locking | https://www.postgresql.org/docs/16/explicit-locking.html"
---
```scene alt="A board says 1 seat left. Asha and Ravi have both read it. They have turned away from each other, and each is writing a ticket for the same seat."
ground(204); box(108,14,104,52,'1 seat left',{fill:'y',size:16}); line(124,2,124,14); line(196,2,196,14); const a=person(82,202,{who:'asha',look:'l',mood:'happy',hr:[48,136]}); const r=person(238,202,{who:'ravi',look:'r',mood:'happy',hr:[272,136]}); paper(12,118,42,34,'A1',{size:14}); paper(268,118,42,34,'A1',{size:14}); path('M122 74Q108 84 104 92',{c:'dim',dash:true}); path('M200 74Q212 84 218 90',{c:'dim',dash:true}); text(160,150,'two tickets',{size:14,c:'r'}); text(160,170,'one seat',{size:14,c:'r'})
```

::: why
Two people press a button in the same second. Their transactions overlap, and running them strictly one after the other would make everybody wait for everybody. So a database lets them run side by side and hides some of it. How much it hides is a choice between speed and safety. If you do not know what your database hides, you will write code that is right when you test it alone, and wrong on the day of the big sale.
:::

```sql run file=seats.sql
create table shows (
  id int primary key, free int not null, version int not null
);
insert into shows values (1, 10, 1);
```

## Read, think, write: one sale is lost | lost update | the second write covers the first

Two servers each read the number, subtract one in their Go code, and write the result.

```sql run sessions with=seats.sql
A> begin;
B> begin;
A> select free from shows where id = 1;
B> select free from shows where id = 1;
A> update shows set free = 9 where id = 1;
A> commit;
B> update shows set free = 9 where id = 1;
B> commit;
A> select free from shows where id = 1;
```

Two tickets sold, and one is counted. Both used transactions, both were committed, nobody saw an error. **All or nothing** was kept. What is missing is the protection from each other.

## What does a transaction see? | a fresh look | read committed: anew per statement

The default in PostgreSQL is **read committed**. You never see work of others that is not committed. But each **statement** takes a fresh look, so one transaction can get two answers to one question:

```sql run sessions with=seats.sql
B> begin;
B> select free from shows where id = 1;
A> update shows set free = 5 where id = 1;
B> select free from shows where id = 1;
B> commit;
```

With `begin isolation level repeatable read`, the whole transaction keeps the picture that its first statement saw. That is good for a report that adds up many tables. If you then try to change a row that someone else has changed since, you get an error instead of a lost update.

## Three cures | three cures | one statement, for update, a version

**1. Let the database calculate.** One statement reads and writes in one go. If another one is at the same row, it waits and then looks again:

```sql run sessions with=seats.sql
A> begin;
A> update shows set free = free - 1 where id = 1 and free > 0;
B> update shows set free = free - 1 where id = 1 and free > 0;
A> commit;
B> select free from shows where id = 1;
```

**2. Lock while you think.** When Go code has to decide, read with `for update`. The next one who asks in this way waits until you are done:

```sql run sessions with=seats.sql
A> begin;
A> select free from shows where id = 1 for update;
B> select free from shows where id = 1 for update;
A> update shows set free = 9 where id = 1;
A> commit;
```

B goes on, and already sees 9.

**3. Compare when you write.** A person looks at a form for ten minutes, and you cannot hold a lock that long. So remember the version you read, and write only if it is still the same:

```sql run with=seats.sql
update shows set free = 9, version = version + 1 where id = 1 and version = 1
returning version;
update shows set free = 9, version = version + 1 where id = 1 and version = 1
returning version;
```

The second one finds no row. Somebody was faster, so tell the person ([409](@status-codes)) or read again.

Take the first cure where you can. It is the shortest, and nobody can forget the lock.

## As if one after the other | serializable | strict, but be ready to retry

Some rules span several rows: "at least one doctor must stay on duty". Two doctors go home at the same time, each sees the other one still there, and each changes only the own row. No lock on **one** row helps. The strictest level finds it, if **all** transactions that touch these rows use it:

```sql run sessions
A> create table duty (who text primary key, here bool);
A> insert into duty values ('Meera', true), ('Dev', true);
A> begin isolation level serializable;
B> begin isolation level serializable;
A> select count(*) from duty where here;
B> select count(*) from duty where here;
A> update duty set here = false where who = 'Meera';
B> update duty set here = false where who = 'Dev';
A> commit;
B> commit;
```

One of the two is refused, with the code **40001**. This is not a bug in your program. It means: "try again". So whoever uses this level needs a loop around the **whole** transaction, including the reads:

```go test file=retry.go quiet vary
package main

import (
	"errors"

	"github.com/jackc/pgx/v5/pgconn"
)

func withRetry(work func() error) (err error) {
	for range 5 {
		err = work() // begin, read, write, commit
		pg, ok := errors.AsType[*pgconn.PgError](err)
		if !ok || (pg.Code != "40001" && pg.Code != "40P01") {
			return err
		}
	}
	return err
}
```

::: trap Two locks in two orders
A sends money from account 1 to 2, and B from 2 to 1.

```sql run sessions
A> create table acc (id int primary key, n int);
A> insert into acc values (1, 100), (2, 100);
A> begin;
B> begin;
A> update acc set n = n - 10 where id = 1;
B> update acc set n = n - 10 where id = 2;
A> update acc set n = n + 10 where id = 2;
B> update acc set n = n + 10 where id = 1;
```

Each holds what the other needs: a **deadlock**. PostgreSQL notices it after about a second and ends one of the two, with the code 40P01. The cure is a fixed order for everybody, for example always the smaller id first. Then the second one waits at the first row and holds nothing yet.
:::

::: predict What does B change?
Read committed. The table `shows` has `free = 1`. A runs `update shows set free = free - 1 where id = 1 and free > 0` and has not committed yet. B runs the same statement and waits. Then A commits. What happens to B, and what if A rolls back?
---
B looks at the row **again**, with the new value 0. The condition `free > 0` is no longer true, so B changes 0 rows, without an error. If A rolls back, the row still has 1, and B gets the seat. So always look at the number of changed rows.
:::

::: exercise Sell the last seat once
Write one statement for "sell two seats of show 1, if two are free" that also gives back how many are left. How does your Go code learn that there were not enough?
---
```sql run with=seats.sql
update shows set free = free - 2 where id = 1 and free >= 2 returning free;
update shows set free = free - 9 where id = 1 and free >= 9 returning free;
```

No row comes back, so `QueryRowContext(...).Scan` returns `sql.ErrNoRows`. Reading and deciding happen inside one statement, so there is no "between" for anyone else.
:::

::: quiz Both transactions use `begin` and `commit` and only read committed. Why can an update still be lost?
- [ ] Because read committed shows work that is not committed yet
- [x] Because each writes a value it worked out from an old read
- [ ] Because PostgreSQL ignores the first of two commits
---
Nothing dirty was seen, and both commits count. The mistake is in the gap between reading and writing. Close it: calculate inside the statement, lock the row, or compare a version.
:::
