---
title: "Project: a seat is never sold twice"
key: "Project: seats"
lead: A cinema, a hundred seats, and four hundred people who press the button in the same second. You build the booking, prove that the naive way fails, and prove that yours does not.
hook: "Many hands reach for the last chair. When the music stops, exactly one person sits on it."
roots: many, truth
links: "project-orders-api: put this store under the web layer you built there; waiting: how the test starts everybody at once and waits for all; tables-keys: the one line that does the hard work; idempotency: the same person may ask twice"
terms: "overselling = selling the same thing twice; hold = a seat kept for someone for a few minutes, not sold yet"
docs: "INSERT ... ON CONFLICT | https://www.postgresql.org/docs/16/sql-insert.html; Explicit Locking | https://www.postgresql.org/docs/16/explicit-locking.html"
---
```scene alt="One chair with a sign A1. Om sits on it, happy. Three others stand around with stretched arms and find nothing."
ground(204); path('M140 162H182V204M140 204V162M182 162V108',{sw:3}); person(158,202,{who:'om',look:'l',sit:true,mood:'happy'}); box(188,108,34,24,'A1',{fill:'y',mono:true,size:14}); person(48,202,{who:'zoya',look:'r',pose:'give',mood:'oh'}); person(96,202,{who:'ravi',look:'r',pose:'hold',mood:'sad'}); person(270,202,{who:'meera',look:'l',pose:'give',mood:'oh'}); text(160,40,'one seat, one person',{size:15})
```

::: why
Selling seats joins the hard parts of this branch. Many people act at the same moment, on the same few rows. A mistake cannot be repaired later, because two people stand in front of one chair. And it will not show on your desk, where you are alone. So the proof has to be a test with a crowd in it.
:::

```sql run file=schema.sql hl=14-15
create table seats (
  show_id int  not null,
  seat    text not null,
  primary key (show_id, seat)
);
insert into seats
select 1, chr(65 + n / 10) || (1 + n % 10) from generate_series(0, 99) n;

create table bookings (
  show_id   int  not null,
  seat      text not null,
  who       text not null,
  booked_at timestamptz not null default now(),
  primary key (show_id, seat),
  foreign key (show_id, seat) references seats
);
```

A hundred seats, A1 to J10. The two marked lines are the heart: a seat of a show can be in `bookings` **once**, and only if it exists.

## Look first, then book: watch it fail | the gap | between look and book, others act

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
	db.SetMaxOpenConns(20)
	db.SetMaxIdleConns(20)
	return db
}
```

This version uses a table **without** a key. It asks whether the seat is free, and then books it. Fifty people want A1:

```go run vary with=db.go,schema.sql hl=7-13
db, ctx := open(), context.Background()
defer db.Close()
db.ExecContext(ctx, `create table naive (seat text, who int)`)

book := func(seat string, who int) {
	var taken bool
	db.QueryRowContext(ctx,
		`select exists (select 1 from naive where seat = $1)`,
		seat).Scan(&taken)
	if taken {
		return
	}
	db.ExecContext(ctx, `insert into naive values ($1, $2)`, seat, who)
}

var wg sync.WaitGroup
for who := range 50 {
	wg.Go(func() { book("A1", who) })
}
wg.Wait()
var sold int
db.QueryRowContext(ctx, `select count(*) from naive`).Scan(&sold)
fmt.Println("seat A1 was sold", sold, "times")
```

Every single step is right. The gap between them is not. A transaction around both would not help either: with [read committed](@isolation), nobody sees the booking of someone who has not committed yet.

## Let the table decide | one insert | the key picks one winner

Do not ask. Insert, and see whether it worked. With several seats, it is all or none:

```go test type file=booking.go with=db.go quiet hl=18,26-27,32
package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
)

var ErrTaken = errors.New("seat is taken")

type Cinema struct{ db *sql.DB }

func (c Cinema) Book(
	ctx context.Context, show int, who string, seats ...string,
) error {
	seats = slices.Sorted(slices.Values(seats)) // the same order for all
	tx, err := c.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, seat := range seats {
		res, err := tx.ExecContext(ctx,
			`insert into bookings (show_id, seat, who)
			values ($1, $2, $3) on conflict do nothing`, show, seat, who)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err == nil && n == 0 {
			err = fmt.Errorf("%s: %w", seat, ErrTaken)
		}
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}
```

If somebody else has inserted the same seat but has not committed yet, this insert **waits**. After their commit it does nothing, and 0 rows means "taken". After their rollback it goes through. If the second seat is taken, the rollback gives the first one back.

## Prove it with a crowd | the crowd | many at once, then count

```go test vary with=db.go,schema.sql,booking.go args="-v" hl=24,38-47
package main

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"sync"
	"sync/atomic"
	"testing"
)

func seat(n int) string { return fmt.Sprintf("%c%d", 'A'+n/10, 1+n%10) }

func TestCrowd(t *testing.T) {
	db, ctx := open(), t.Context()
	defer db.Close()
	cinema := Cinema{db}
	var won, lost atomic.Int64
	var wg sync.WaitGroup
	for i := range 400 { // everybody wants two random seats
		wg.Go(func() {
			a, b := rand.N(100), rand.N(99)
			b = (a + 1 + b) % 100 // never the same as a
			err := cinema.Book(ctx, 1, fmt.Sprint("v", i), seat(a), seat(b))
			switch {
			case err == nil:
				won.Add(1)
			case errors.Is(err, ErrTaken):
				lost.Add(1)
			default:
				t.Error(err)
			}
		})
	}
	wg.Wait()

	var sold, halves int64
	err := db.QueryRowContext(ctx, `select coalesce(sum(n), 0),
		count(*) filter (where n <> 2)
		from (select who, count(*) as n from bookings group by who) x`).
		Scan(&sold, &halves)
	if err != nil {
		t.Fatal(err)
	}
	if sold != 2*won.Load() || halves != 0 {
		t.Errorf("sold %d, won %d, halves %d", sold, won.Load(), halves)
	}
	t.Logf("%d won, %d lost, %d seats sold", won.Load(), lost.Load(), sold)
}
```

The numbers differ on each run, and the sums always agree: two seats for each winner, none for the others, and no other kind of error. `count(*) filter (where ...)` counts only the rows that fit.

## A hold while they pay | a hold | a row with an end time, not a lock

Paying takes minutes. Never keep a [transaction](@transactions) open for a person. Write down that the seat is held, and **until when**. A hold that has run out may be taken over in the same single statement:

```sql run hl=8-11
create table holds (
  seat text primary key, who text not null, until timestamptz
);
insert into holds values ('A1', 'Asha', now() + interval '5 minutes');
insert into holds values ('A2', 'Asha', now() - interval '1 second');

prepare hold (text, text) as
insert into holds values ($1, $2, now() + interval '5 minutes')
on conflict (seat) do update
set who = excluded.who, until = excluded.until
where holds.until < now() returning seat, who;
execute hold ('A1', 'Ravi');
execute hold ('A2', 'Ravi');
```

A1 is still held for Asha, so Ravi gets no row. The hold on A2 is over, so Ravi gets it. `excluded` means the row that wanted to come in. (`prepare` gives a statement a name, so that we can run it twice.) Nobody has to clean up old holds in time: a hold that has run out does not count.

::: trap Two friends, two orders
Without the `slices.Sorted` line, one visitor may book A1 then A2, and another A2 then A1:

```sql run sessions with=schema.sql
A> begin;
B> begin;
A> insert into bookings values (1, 'A1', 'Asha') on conflict do nothing;
B> insert into bookings values (1, 'A2', 'Ravi') on conflict do nothing;
A> insert into bookings values (1, 'A2', 'Asha') on conflict do nothing;
B> insert into bookings values (1, 'A1', 'Ravi') on conflict do nothing;
```

Each waits for the other, until PostgreSQL ends one of them. Nothing is sold twice, but a visitor sees an error 500 for no reason of theirs. Sort first, and it cannot happen.
:::

::: predict A seat that does not exist
Somebody sends the seat `Z99`. Our Go code never checks it. What happens?
---
```sql run error with=schema.sql
insert into bookings (show_id, seat, who) values (1, 'Z99', 'Om')
on conflict do nothing;
```

The foreign key refuses it. `on conflict do nothing` forgives only a double key, not this. `Book` returns the error of the database, and the web layer should turn it into a 404 or 422. The code for it is 23503.
:::

::: exercise The answer got lost
Asha books A1, the answer never arrives, and the app asks again. Now it hears "taken", although Asha has the seat. Change the statement so that the **same** person gets a success, and everybody else still gets 0 rows.
---
```sql run with=schema.sql
prepare book (text, text) as
insert into bookings (show_id, seat, who) values (1, $1, $2)
on conflict (show_id, seat) do update set who = excluded.who
where bookings.who = excluded.who
returning seat, who;
execute book ('A1', 'Asha');
execute book ('A1', 'Asha');
execute book ('A1', 'Ravi');
```

The update changes nothing, but it counts as a row. So booking is now [idempotent](@safe-methods) for each person, even without a key.
:::

::: quiz Which part makes it impossible to sell a seat twice?
- [ ] The transaction around the inserts
- [ ] The `slices.Sorted` before the loop
- [ ] The test with 400 goroutines
- [x] The primary key on show and seat
---
The transaction gives all or none, the sorting prevents deadlocks, and the test shows that it works. Only the key says no, whoever writes, from whichever server, also next year in code that you have not written yet.
:::
