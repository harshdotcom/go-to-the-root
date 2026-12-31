---
title: "Queues: do it later, but do not forget it"
key: Queue
lead: Not all work has to be done while the person waits. Write the job down, answer at once, and let a worker do it when there is time. A queue also turns a sudden crowd into a line.
hook: "The cook does not take orders at the door: the slip hangs on the rail, and the guest can already sit down."
roots: many, failure
links: "worker-pools: the same idea inside one program; channels: a queue that is lost when the program stops; transactions: the job and its reason are saved together; littles-law: why a queue that grows does not get better by waiting"
terms: "job = a piece of work that is written down for later; queue = a place where jobs wait; worker = a program or goroutine that takes jobs and does them; back pressure = telling the sender to slow down or to stop"
docs: "The Locking Clause, SKIP LOCKED | https://www.postgresql.org/docs/16/sql-select.html#SQL-FOR-UPDATE-SHARE; 202 Accepted, RFC 9110 | https://www.rfc-editor.org/rfc/rfc9110.html#name-202-accepted"
---
```scene alt="Zoya hangs a slip on a rail with three other slips. At the other end, Dev, the cook, takes the first slip."
ground(204); line(74,62,262,62,{sw:3}); for(const [x,t,f] of [[96,'4','y'],[138,'3','w'],[180,'2','w'],[226,'1','w']]){line(x+14,62,x+14,70,{sw:1.8}); box(x,70,28,36,t,{fill:f,mono:true})} person(56,202,{who:'zoya',look:'r',mood:'happy',hr:[96,96]}); person(282,202,{who:'dev',look:'l',mood:'calm',hr:[254,92]}); arrow([206,126],[138,126],{c:'dim',head:0}); arrow([134,126],[212,126],{c:'soft'}); text(170,146,'one after the other',{size:14,c:'soft'})
```

::: why
A person waits for your answer, and some work takes long: sending a mail, making a bill as a PDF, asking another company. Most of it does not change the answer. People also come in waves, and a machine that is large enough for the highest wave sleeps the rest of the day. If you separate **accepting** a job from **doing** it, both problems get smaller. But then the job lives longer than the request, so it has to be written down in a place that does not forget.
:::

## Say yes now, work later | later | save the job, answer 202

The handler does two short things. It saves the job, and it answers. `202 Accepted` means: I have it, it is not done yet.

```sql file=schema.sql run
create table jobs (
  id      bigint generated always as identity primary key,
  kind    text not null,
  todo    text not null,
  done_at timestamptz
);
create index on jobs (id) where done_at is null;
insert into jobs (kind, todo) values
  ('mail', 'asha'), ('mail', 'ravi'), ('bill', '1001'), ('bill', '1002')
returning id, kind, todo;
```

A table in the database that you already have is a good first queue. It has a great advantage: the order and the job "send the bill" can be saved in the same [transaction](@transactions). Either both are there, or none.

## Two workers, no fight | skip locked | take a free row, step over taken ones

Two workers ask for the next job at the same moment. Both would see row 1. With a plain `for update`, the second one waits until the first has finished, and nothing is won. `skip locked` says: pass over the rows that somebody holds.

```sql run sessions with=schema.sql
A> begin;
A> select id, todo from jobs where done_at is null
A> order by id limit 1 for update skip locked;
B> begin;
B> select id, todo from jobs where done_at is null
B> order by id limit 1 for update skip locked;
A> update jobs set done_at = now() where id = 1;
A> commit;
B> rollback;
A> select id, todo, done_at is not null as done from jobs order by id;
```

A took job 1, and B got job 2 at once. Then B gave up, and job 2 is free again. The same happens if the program of B crashes: the connection breaks, the database ends the transaction, and the job is back in the line.

```go run with=schema.sql hl=27-29
package main

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"sync"
	"sync/atomic"

	_ "github.com/jackc/pgx/v5/stdlib"
)

var done atomic.Int64

// work does one job. It returns sql.ErrNoRows when the queue is empty.
func work(db *sql.DB) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback() // does nothing after a commit

	var id int
	var todo string
	err = tx.QueryRow(`select id, todo from jobs
		where done_at is null
		order by id limit 1
		for update skip locked`).Scan(&id, &todo)
	if err != nil {
		return err
	}
	// ... send the mail here ...
	done.Add(1)
	_, err = tx.Exec("update jobs set done_at = now() where id = $1", id)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func main() {
	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		panic(err)
	}
	defer db.Close()
	_, err = db.Exec(`insert into jobs (kind, todo)
		select 'mail', 'user ' || n from generate_series(1, 96) n`)
	if err != nil {
		panic(err)
	}
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			for {
				if err := work(db); err != nil {
					if !errors.Is(err, sql.ErrNoRows) {
						fmt.Println(err)
					}
					return
				}
			}
		})
	}
	wg.Wait()
	fmt.Println("jobs done:", done.Load(), "of 100")
}
```

Four workers, 100 jobs, none done twice. A real worker does not stop when the queue is empty. It waits a second and looks again. Keep the work inside the transaction short, because it holds a connection.

## A peak becomes a line | smooth the peak | the queue waits, not the machine

In one second 500 orders arrive, then nothing for a while. The workers can do 50 in a second.

```go run
waiting := 0
coming := []int{20, 500, 30, 20, 10, 20, 10, 10, 20, 10, 10}
for second, arrive := range coming {
	waiting += arrive
	did := min(waiting, 50)
	waiting -= did
	fmt.Printf("second %2d: %3d new, %2d done, %3d waiting\n",
		second, arrive, did, waiting)
}
```

No machine did more than 50 in a second, and nobody got an error. The price is time: the last of the 500 waited about nine seconds. For a mail that is fine.

## When it only grows | back pressure | a full queue says no, early

A queue helps with a **peak**. It does not help if more comes in than goes out all day. Then each job waits longer than the one before, and in the end the mail about today's lunch arrives tomorrow. So give the queue a size, and refuse when it is full.

```go run hl=4-8
queue := make(chan int, 3)
accept := func(job int) error {
	select {
	case queue <- job:
		return nil
	default: // full: do not wait, say no
		return errors.New("busy, try later")
	}
}
for job := range 5 {
	fmt.Println(job, accept(job))
}
```

The person gets a clear no after a millisecond, not silence after a minute. In HTTP this is `503` with a `Retry-After` header. Telling the sender about your limit is called **back pressure**. Watch two numbers in every queue: how many jobs wait, and how old the oldest one is. The age tells you more.

::: trap "I will do it in a goroutine"
The handler answers and starts `go sendMail(order)`. It works on your laptop. But this goroutine lives only in the memory of the program. A release, a crash or a full machine ends it, and nobody will ever know that a mail was missing. If a person would miss it, write it down first. A goroutine is the right place for work that may be lost.
:::

::: predict The slow job
Four workers take jobs in order. Most jobs need 10 ms. One customer orders four huge reports, and each needs 20 minutes. What happens to the 5000 small mails behind them?
---
All four workers take a report, and the mails wait for 20 minutes. Give different kinds of work different queues, or keep one worker that takes only short jobs. One line for everything is as slow as its slowest guests.
:::

::: exercise Not before noon
Add a time to the job, so that it is not taken before this time. Which column do you add, and how does the question of the worker change? Show that only the job that is due comes back.
---
```sql run with=schema.sql
alter table jobs add column run_at timestamptz not null default now();
update jobs set run_at = now() + interval '1 hour' where id <> 3;
select id, kind, todo from jobs
where done_at is null and run_at <= now()
order by run_at, id limit 1
for update skip locked;
```

With this one column you have reminders, and also a second try after some minutes: set `run_at` into the future instead of marking the job as done.
:::

::: quiz What does a longer queue give you?
- [ ] More work done in a second
- [ ] A shorter wait for each job
- [x] Room for a peak, paid with a longer wait
---
Only faster work or more workers finish more in a second. The queue moves work from a crowded second to a quiet one. If no quiet second comes, it only grows.
:::
