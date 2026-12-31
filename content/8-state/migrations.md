---
title: "Migrations: change the tables while people use them"
key: Migration
lead: A schema has to change, and the shop stays open. Old and new code will use the same tables for a while, so every step has to suit both.
hook: "When you move house, you keep both keys for a few days: first bring everything to the new one, then give the old key back."
roots: change, truth
links: "versioning: the same three steps for an API; releases: why two versions of your code run at once; transactions: in PostgreSQL a schema change can be rolled back too; isolation: a lock on the whole table is a lock for everybody"
terms: "migration = a numbered change to the schema; expand and contract = first add the new form, move everything over, then remove the old one; backfill = filling a new column for the rows that already exist; lock = the right to use a row or table while others wait"
docs: "ALTER TABLE | https://www.postgresql.org/docs/16/sql-altertable.html; CREATE INDEX | https://www.postgresql.org/docs/16/sql-createindex.html; Explicit Locking | https://www.postgresql.org/docs/16/explicit-locking.html"
---
```scene alt="Tara carries a box from an old house to a new house. Two keys, for the old and for the new house, hang beside each other."
ground(204); path('M8 118L48 86L88 118V204H8Z',{fill:'w',c:'dim'}); door(48,204,{w:26,h:48}); path('M232 104L274 70L314 104V204H232Z',{fill:'y'}); door(273,204,{w:28,h:52}); person(160,202,{who:'tara',look:'r',walk:true,pose:'hold',mood:'happy'}); box(182,120,38,30,'',{fill:'s',r:2}); line(182,130,220,130,{sw:1.4}); key(120,30,1.2,{fill:'w'}); key(166,30,1.2); text(134,58,'old',{size:14}); text(180,58,'new',{size:14}); text(156,14,'both keys, for a while',{size:14,c:'soft'})
```

::: why
Code can be replaced in seconds, and if the new version is bad you put the old one back. Data cannot: there is one copy of it, it is large, and it is in use. When you release, your servers restart one after the other, so for some minutes the **old** code and the **new** code work with the same tables. A change that suits only one of them breaks the other in the middle of the day.
:::

## Two versions, one table | both run | a rename breaks the code of yesterday

You rename a column, in one short, clean step:

```sql run file=people.sql
create table people (id int primary key, name text not null);
insert into people values (1, 'Asha Rao'), (2, 'Ravi Das');
```

```sql run error with=people.sql
alter table people rename column name to full_name;
select name from people where id = 1;
```

The new code is happy. Every server that still runs the old code now answers 500. Do the rename after the release, and the new code fails instead. There is no right moment for one big step, so there have to be several small ones.

## Expand, move, contract | three steps | add new, copy over, remove old

```scene w=640 h=190 alt="Four stages of a table. First only the column name. Then name and full_name side by side, first half filled, then both full. Last only full_name." cap="At every stage, the code that is running then finds what it needs."
const st=[['old',['name']],['expand',['name',['full_name','y']]],['move',['name',['full_name','y']]],['contract',[['full_name','y']]]]; st.forEach(([t,c],i)=>{ const x=14+i*158,w=c.length*70; text(x+68,24,t,{size:15}); cells(x+(136-w)/2,38,c,{cw:70,h:28,size:12}); for(let r=0;r<2;r++) cells(x+(136-w)/2,66+r*26,c.map(q=>{ const n=Array.isArray(q)?q[0]:q; return n==='full_name'&&i===1?null:[['Asha','Ravi'][r],Array.isArray(q)?'y':'w']; }),{cw:70,h:26,size:12.5}); if(i<3) arrow([x+108,19],[x+186,19],{c:'g',head:7}); }); text(82,146,'v1',{size:14}); text(240,146,'v1, then v2',{size:14}); text(398,146,'v2, then v3',{size:14}); text(556,146,'v4',{size:14}); text(240,166,'v2 writes both',{size:13,c:'soft'}); text(398,166,'v3 reads the new one',{size:13,c:'soft'}); text(556,166,'forgot the old one',{size:13,c:'soft'})
```

1. **Expand.** Add the new column. It may be NULL, because the old code does not know it. Release code (v2) that writes **both** columns and still reads the old one.
2. **Move.** When only v2 is running, fill the new column for the old rows, in small portions. Then release code (v3) that **reads** the new one. It still writes both, because some servers with v2 are alive and read the old one.
3. **Contract.** When only v3 is running, release code (v4) that does not know the old column. When only v4 is running, drop it.

```sql run with=people.sql
-- expand: before v2
alter table people add column full_name text;
-- v2 writes both
insert into people (id, name, full_name) values (3, 'Om Jain', 'Om Jain');
-- move: again and again, until it changes 0 rows
update people set full_name = name
where id in (select id from people where full_name is null limit 1000);
-- v3 reads the new one. Before v4, which no longer fills the old one:
alter table people alter column name drop not null;
-- contract: when only v4 is running
alter table people drop column name;
select * from people order by id;
```

It is slow, and at each step before the last you can stop, or go one version back. That is its value. Only the dropped column does not come back. Many changes need only the first step: a new table or a new column that may be NULL disturbs nobody.

## Numbered files, each run once | numbered | the database remembers its number

Each change is a file in your repository: `001_people.sql`, `002_full_name.sql`. A table in the database remembers which ones have run. That is the heart of every migration tool. With `open` from [the lesson about sql.DB](@go-and-sql):

```go test file=db.go quiet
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
	return db
}
```

```go run with=db.go
type step struct{ name, sql string }

func migrate(ctx context.Context, db *sql.DB, steps []step) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// one server at a time: the lock ends with the transaction
	_, err = tx.ExecContext(ctx, `select pg_advisory_xact_lock(1);
		create table if not exists migrations (name text primary key)`)
	if err != nil {
		return err
	}
	for _, s := range steps {
		res, err := tx.ExecContext(ctx, `insert into migrations values ($1)
			on conflict do nothing`, s.name)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			continue // done long ago
		}
		if _, err := tx.ExecContext(ctx, s.sql); err != nil {
			return fmt.Errorf("%s: %w", s.name, err)
		}
		fmt.Println("ran", s.name)
	}
	return tx.Commit()
}

db, ctx := open(), context.Background()
defer db.Close()
steps := []step{
	{"001_people", `create table people (id int primary key, name text)`},
}
fmt.Println(migrate(ctx, db, steps))
steps = append(steps,
	step{"002_full_name", `alter table people add column full_name text`})
fmt.Println(migrate(ctx, db, steps))
```

In PostgreSQL, most schema changes can be part of a transaction, so a step that fails leaves nothing half done. Never edit a file that has already run somewhere. Write the next one.

## Watch the locks | short locks | a waiting ALTER stops everybody

Most forms of `alter table` need the table for themselves, even if only for a moment. If a long query is reading, the `alter` waits, and everyone who comes **after** it waits behind it. So set a limit, and try again later:

```sql run sessions with=people.sql
A> begin;
A> select count(*) from people;
B> set lock_timeout = '300ms';
B> alter table people add column city text;
A> commit;
B> alter table people add column city text;
```

What takes long, and what does not:

| Change | On a large table |
|---|---|
| add a column, also with a constant default | a moment |
| drop a column | a moment |
| change the type of a column | usually rewrites the table |
| `set not null` | reads the whole table |
| `create index` | stops all writers until it is built |
| `create index concurrently` | takes longer, but people go on reading and writing |

`concurrently` cannot run inside a transaction, so it gets a file of its own, run without one. If it fails, it leaves an invalid index behind, which you drop before you try again.

::: trap One update for ten million rows
`update people set full_name = name;` looks innocent. It is one transaction: all changed rows stay locked until the end, and an error at the last row throws away an hour of work. In portions of a thousand, each its own transaction, others get in between, and after an error you go on where you were.
:::

::: predict A new column that must not be empty
You add `alter table orders add column currency text not null` to a table with a million rows. What does PostgreSQL say? And with `default 'INR'`?
---
```sql run error
create table orders (id int);
insert into orders values (1);
alter table orders add column currency text not null;
alter table orders add column currency text not null default 'INR';
select * from orders;
```

The first is refused, because the existing rows would have NULL. The second works at once, however many rows there are: PostgreSQL notes the default once and does not write each row. It also suits the old code, whose inserts do not mention the column.
:::

::: exercise Split a column
`people.name` should become `first_name` and `last_name`. List the steps and the releases in order. What do you do with a person who has only one name?
---
1. Add both columns, may be NULL. 2. Release code that writes all three and reads `name`. 3. Backfill in portions. 4. Release code that reads the new ones and still writes all three. 5. Release code that does not know `name` (allow NULL there first). 6. Drop `name`.

For one name, decide **before** step 3: for example, `last_name` may stay NULL. Real data always has cases that the plan did not know, so look at it first with a `select`. And ask whether you need the split at all: names do not follow one pattern in the world, and one `full_name` is often the better design.
:::

::: quiz In which order do you remove a column that nobody needs any more?
- [ ] Drop the column, then release the code that does not use it
- [ ] Do both in the same second
- [x] Release code that does not use it, wait until all servers run it, then drop
---
While one server with the old code is still alive, its queries name the column. First nobody uses it, then it goes. For adding it is the other way round: first the column, then the code.
:::
