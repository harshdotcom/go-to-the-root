---
title: "Transactions: all of it, or nothing"
key: All or nothing
lead: Some steps belong together, and between them the world is wrong. Put them into a transaction. Then nobody ever sees the middle, not even after a crash.
hook: "The coin and the apple change hands together. Neither lets go before the other has a grip."
roots: failure, truth, many
links: "defer: the rollback that runs on every way out; write-ahead-log: the commit is one record at the end of the log; idempotency: the key and the work belong in one transaction; queues: how to do something outside without breaking the promise"
terms: "transaction = a group of steps that happen completely or not at all; commit = make all steps of a transaction count; roll back = undo everything since the transaction began"
docs: "Transactions, a tutorial | https://www.postgresql.org/docs/16/tutorial-transactions.html; Executing transactions in Go | https://go.dev/doc/database/execute-transactions"
---
```scene alt="Zoya and Kabir over a counter. Zoya holds out a coin, Kabir holds out an apple. Both hold on until both have a grip."
ground(204); person(62,202,{who:'zoya',look:'r',pose:'give',mood:'happy',hr:[104,130]}); person(258,202,{who:'kabir',look:'l',pose:'give',mood:'happy',hr:[216,130]}); line(96,156,224,156,{sw:3}); line(108,156,108,204); line(212,156,212,204); ring(120,130,12,12,{fill:'y'}); text(120,135,'5',{size:15,free:true}); path('M200 122Q190 112 184 124Q182 142 198 144Q214 142 212 126Q208 114 200 122Z',{fill:'r'}); path('M199 121Q199 112 206 110',{}); arrow([136,118],[176,118],{c:'g',bend:-.3}); arrow([176,146],[136,146],{c:'g',bend:-.3}); text(160,62,'both at once',{size:15}); text(160,82,'or not at all',{size:15})
```

::: why
A transfer of 100 rupees is two changes: take from one account, give to another. Each alone is wrong. Between the two, a program can crash, a cable can break, or the second change can be refused. And while the first is done and the second is not, somebody may look and see money that is nowhere. A computer does one thing after the other, so there is always a "between". The database can promise that nobody ever finds you in it.
:::

```sql run file=bank.sql
create table accounts (
  name    text primary key,
  balance int not null check (balance >= 0)
);
insert into accounts values ('asha', 500), ('ravi', 100);
```

## Begin, commit, or roll back | begin, commit | the end decides over all steps

```sql run error with=bank.sql
begin;
update accounts set balance = balance + 900 where name = 'ravi';
update accounts set balance = balance - 900 where name = 'asha';
rollback;
select * from accounts order by name;
```

Ravi's 900 had arrived, then Asha's account said no. After `rollback`, both changes are gone, as if nothing had been tried. With `commit` in place of `rollback` the result is the same here: after an error, a transaction in PostgreSQL can only end in a rollback.

Without a `begin`, each statement is a transaction of its own. So one `update` over a thousand rows also changes all of them or none.

## The shape in Go | the shape | begin, defer rollback, work, commit

```go test file=db.go quiet
package main

import (
	"database/sql"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// open connects to the bank of this lesson.
func open() *sql.DB {
	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		panic(err)
	}
	return db
}
```

```go run type with=db.go,bank.sql hl=6,14
func move(ctx context.Context, db *sql.DB, from, to string, n int) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() // does nothing after a Commit

	add := `update accounts set balance = balance + $1 where name = $2`
	_, err1 := tx.ExecContext(ctx, add, n, to)
	_, err2 := tx.ExecContext(ctx, add, -n, from)
	if err := errors.Join(err1, err2); err != nil {
		return err
	}
	return tx.Commit()
}

db, ctx := open(), context.Background()
defer db.Close()
fmt.Println(move(ctx, db, "asha", "ravi", 200))
fmt.Println(move(ctx, db, "asha", "ravi", 900))
var asha, ravi int
db.QueryRow(`select balance from accounts where name = 'asha'`).Scan(&asha)
db.QueryRow(`select balance from accounts where name = 'ravi'`).Scan(&ravi)
fmt.Println(asha, ravi)
```

`defer tx.Rollback()` stands directly after `BeginTx`, so every way out, an error, an early return or a panic, undoes the work. After a successful `Commit` it does nothing. And look at the error of `Commit`: only when it returns without one do you know that the work is saved. If the cable breaks during the commit, you do not know, because the answer may be all that was lost.

One more check belongs in a real bank: an update for a name that does not exist changes [0 rows without an error](@go-and-sql), and then the money is gone. Look at `RowsAffected` after each step.

## Everything through tx | one connection | db goes another way, outside

A transaction lives on **one** connection, and `tx` holds it. `db` is the [pool](@go-and-sql): it takes another connection, which does not know your unfinished work.

```go run with=db.go,bank.sql hl=6,8
db, ctx := open(), context.Background()
defer db.Close()
tx, _ := db.BeginTx(ctx, nil)
tx.ExecContext(ctx, `insert into accounts values ('meera', 50)`)
var inside, outside int
tx.QueryRowContext(ctx, `select count(*) from accounts`).Scan(&inside)
// the pool gives a second connection
db.QueryRowContext(ctx, `select count(*) from accounts`).Scan(&outside)
tx.Rollback()
fmt.Println("inside:", inside, "outside:", outside)
```

So pass `tx` to the functions that do the steps. An interface with the methods that both `*sql.DB` and `*sql.Tx` have lets one function work with either.

## Short, and nothing outside | keep it short | no HTTP call, no waiting for people

While a transaction is open, it holds a connection, and the rows it changed are locked for other writers. If you call a payment service in the middle and it takes 10 seconds, everybody who needs these rows waits 10 seconds too.

```scene w=640 h=170 alt="Two time lines. Above, a long transaction with a slow HTTP call inside blocks three waiting people. Below, the call comes first and the transaction is short." cap="Do the slow thing before or after. Between begin and commit there is only the database."
text(14,36,'long',{anchor:'start',size:14}); box(90,16,60,32,'update',{fill:'y',size:13}); box(150,16,330,32,'HTTP call, nobody knows how long',{fill:'r',size:14}); box(480,16,70,32,'commit',{fill:'y',size:13}); text(320,72,'the row is locked all this time, others wait',{size:14,c:'r'}); text(14,124,'short',{anchor:'start',size:14}); box(90,104,270,32,'HTTP call',{fill:'w',size:14}); box(400,104,60,32,'update',{fill:'y',size:13}); box(460,104,70,32,'commit',{fill:'y',size:13}); text(465,158,'locked only here',{size:14,c:'g'})
```

There is a second reason. A rollback undoes only what the **database** did. A mail that was sent, or a card that was charged, stays that way. If something outside must follow, write the wish into a table in the same transaction, and let another program carry it out after the commit. This is called an **outbox**, and you will meet it again with [queues](@queues).

::: trap Going on after an error
In PostgreSQL, the first error spoils the whole transaction:

```sql run error with=bank.sql
begin;
insert into accounts values ('ravi', 1);
insert into accounts values ('meera', 50);
commit;
select count(*) from accounts;
```

The second insert was fine, but nobody listens any more. The `commit` ends as a rollback, and in Go `tx.Commit` returns an error. If a duplicate is something you expect, say so in the statement: `on conflict (name) do nothing`.
:::

::: predict What is left?
A transaction adds a row. Before the commit, somebody pulls the plug of the database server. The server starts again. Is the row there?
---
No. The commit is the moment that counts. On the restart, PostgreSQL reads its [log](@write-ahead-log), finds no commit for this transaction, and nobody ever sees its row. Had the commit returned to your program, the row would be there.
:::

::: exercise One helper for all transactions
Write `inTx(ctx, db, work func(tx *sql.Tx) error) error`. It begins, calls `work`, and commits if there was no error. Use it to add two accounts, the second of which already exists.
---
```go run with=db.go,bank.sql
type work func(tx *sql.Tx) error

func inTx(ctx context.Context, db *sql.DB, do work) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := do(tx); err != nil {
		return err
	}
	return tx.Commit()
}

db, ctx := open(), context.Background()
defer db.Close()
err := inTx(ctx, db, func(tx *sql.Tx) error {
	for _, name := range []string{"meera", "ravi"} {
		_, err := tx.ExecContext(ctx,
			`insert into accounts values ($1, 0)`, name)
		if err != nil {
			return fmt.Errorf("add %s: %w", name, err)
		}
	}
	return nil
})
var n int
db.QueryRow(`select count(*) from accounts`).Scan(&n)
fmt.Println(err)
fmt.Println("accounts:", n)
```

Meera is not there either. With this helper nobody can forget the rollback, and the steps stand there without noise.
:::

::: quiz Inside a transaction you use `db.Exec` by mistake instead of `tx.Exec`. Then the transaction is rolled back. What happened to that one statement?
- [x] It stays, because it ran outside the transaction
- [ ] It is rolled back with the others
- [ ] It never ran, because `db` is locked
---
`db` took another connection, where the statement was a transaction of its own and was committed at once. If it touches a row that your `tx` has changed, it is worse: it waits for you, and you wait for it.
:::
