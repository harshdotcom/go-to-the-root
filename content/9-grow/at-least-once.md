---
title: "At least once: every message may come twice"
key: At least once
lead: A worker takes a message, does the work, and tells the queue that it is done. If the last step gets lost, the message comes again. You cannot prevent this, so make the second time harmless.
hook: "Nobody answered the bell, so the post comes again tomorrow: better two rings than a letter that never arrives."
roots: failure, truth
links: "idempotency: the same problem and the same cure at the front door; queues: where the messages wait; tcp: the network under it repeats packets for the same reason; wrapping-errors: tell a passing error from one that will never go away"
terms: "acknowledge = tell the queue that a message is done and may be deleted; at least once = no message is lost, some come twice; at most once = none comes twice, some are lost; outbox = a table for messages, filled in the same transaction as the change; dead letter = a message that failed too often and is put aside"
docs: "Consumer Acknowledgements, RabbitMQ | https://www.rabbitmq.com/docs/confirms; Transactional outbox | https://microservices.io/patterns/data/transactional-outbox.html"
---
```scene alt="Dev, a postman, stands at a door with a letter for the second time. Behind the door Om already holds the same letter."
ground(204); const d=person(58,202,{who:'dev',look:'r',pose:'give',mood:'think',say:'No answer.\nI ring again.'}); held(d,'A7',{size:13}); door(160,204,{w:52,h:106}); const o=person(250,202,{who:'om',look:'l',mood:'oh',pose:'give'}); held(o,'A7',{size:13}); text(252,78,'I already\nhave it',{size:14})
```

::: why
"Done" is a message too, and every message can get lost. The worker did the job, and then the cable broke, or the worker crashed one instant before it could say so. From the side of the queue, this looks the same as a worker that never began. The queue has only two choices. It can forget the message and risk that the work was never done, or send it again and risk that it is done twice. There is no third choice, because the information that would tell them apart is exactly what was lost.
:::

## When do you tick it off? | acknowledge | tick off after the work, not before

To **acknowledge** a message means to tell the queue: you may forget this one. Do it before the work, or after? Here a worker crashes now and then, always between its two steps.

```go run type hl=9,16
r := rand.New(rand.NewPCG(1, 2))
crash := func() bool { return r.IntN(10) == 0 }

run := func(ackFirst bool) (lost, twice int) {
	for range 1000 {
		times := 0
		for acked := false; !acked; { // the queue sends until it hears "done"
			if ackFirst {
				acked = true
				if crash() {
					continue // the work was never done
				}
				times++
				continue
			}
			times++ // the work first
			if crash() {
				continue // done, but nobody was told
			}
			acked = true
		}
		if times == 0 {
			lost++
		}
		if times > 1 {
			twice++
		}
	}
	return lost, twice
}
lost, twice := run(true)
fmt.Println("tick off first: lost", lost, " twice", twice)
lost, twice = run(false)
fmt.Println("work first:     lost", lost, " twice", twice)
```

The first way is **at most once**, the second is **at least once**. For a measurement each second, losing one is fine. For a payment or a mail you want the second way. So the rest of this lesson is about "twice".

## Why not exactly once? | no last message | the last "I got it" can be lost

Could the queue ask the worker, "did you get my ok?" And the worker answer that question? Then **that** answer can get lost. However many messages you add, there is always a last one, and nobody knows whether it arrived. Over a line that can lose messages, two sides can never both be sure.

```scene w=640 h=190 alt="A queue sends job 7 to a worker. The worker does it. The worker's done message is lost on the way. The queue sends job 7 again." cap="The work is done. The queue cannot know it."
line(150,34,150,184,{c:'dim',sw:2}); line(490,34,490,184,{c:'dim',sw:2}); box(95,8,110,28,'queue',{fill:'w'}); box(435,8,110,28,'worker',{fill:'w'}); arrow([156,58],[484,66],{label:'job 7'}); box(500,62,112,26,'does the work',{fill:'g',size:13.5}); arrow([484,104],[330,112],{label:'done',lx:30}); cross(318,113,10); arrow([156,150],[484,158],{label:'job 7 again'}); text(82,116,'silence',{size:14,c:'soft'})
```

When a product says "exactly once", it means **the effect** happens once, inside its own borders: it remembers what it has seen. You can do that too.

## Make the second time harmless | remember the id | job id and effect, one commit

Every message has an id. Save the id together with the effect, in one transaction. A second copy finds its own id and does nothing.

```sql file=schema.sql run
create table account (who text primary key, points int not null);
create table seen (message_id text primary key);
insert into account values ('asha', 100);

create function give(id text, whom text, n int) returns text as $$
begin
  insert into seen values (id) on conflict do nothing;
  if not found then
    return 'seen before, nothing to do';
  end if;
  update account set points = points + n where who = whom;
  return 'done';
end $$ language plpgsql;

select give('A7', 'asha', 50);
select give('A7', 'asha', 50);
select points from account where who = 'asha';
```

A function in PostgreSQL runs inside one transaction, so the id and the points are saved together or not at all. The same two statements in a Go transaction do the same. Some work needs no table at all, because it is idempotent by nature: "set the price to 400" may come ten times, "raise it by 50" may not.

## Change and message in one commit | the outbox | write the message in the same transaction

The other end has the same problem. You save an order, and then send a message "order placed". A crash between the two leaves an order that nobody hears about. Send first, and a crash leaves a message about an order that does not exist.

So write the message into a table, next to the order. A small program, the **relay**, reads the table and sends.

```sql run
create table orders (id int primary key, item text);
create table outbox (
  id      bigint generated always as identity primary key,
  body    text not null,
  sent_at timestamptz
);

begin;
insert into orders values (1, 'tea');
insert into outbox (body) values ('order 1 placed');
commit;

begin;
insert into orders values (2, 'milk');
insert into outbox (body) values ('order 2 placed');
rollback;

select id, body from outbox where sent_at is null order by id;
```

Order 2 was taken back, and its message with it. The relay may crash after sending and before it writes `sent_at`. Then it sends once more. It is at least once again, and the reader already knows what to do about that.

::: trap The message that kills every worker
One message has a broken date. The worker returns an error, the queue sends it again, and again, for ever. It takes the time of all the good ones. Count the tries. After a few, put the message aside in a **dead letter** table with its error, and let a person look at it. A dead letter table that nobody looks at is a bin.
:::

::: predict The mail
A worker takes the job "send a mail to Asha", sends it, and saves the job as done. Sending happens at another company, outside your transaction. Can you promise that Asha gets exactly one mail?
---
No. A crash after sending and before saving gives two mails. Saving first can give none. What helps is a mail service that accepts an [idempotency key](@idempotency): you send the job id with every try, and the service drops the second one. The memory has to be where the effect is.
:::

::: exercise Put it aside
Write `handle(m *Message, work func(string) error) string`. It returns "done" if the work succeeds, "again" if it failed, and "dead" when it has failed three times. Try it with a message that can never work.
---
```go run
type Message struct {
	Body  string
	Tries int
}

func handle(m *Message, work func(string) error) string {
	m.Tries++
	err := work(m.Body)
	switch {
	case err == nil:
		return "done"
	case m.Tries >= 3:
		return "dead"
	}
	return "again"
}

parse := func(s string) error {
	_, err := time.Parse(time.DateOnly, s)
	return err
}
for _, body := range []string{"2027-01-04", "2027-13-99"} {
	m := &Message{Body: body}
	for result := "again"; result == "again"; {
		result = handle(m, parse)
		fmt.Println(body, "try", m.Tries, result)
	}
}
```

Trying at once is only for the demonstration. A real queue waits longer before each new try, as in the lesson on [retries](@retries).
:::

::: quiz A queue promises "at least once". What must your worker be ready for?
- [ ] Some messages never arrive
- [x] The same message arrives again, even after you finished it
- [ ] Messages arrive only in the order in which they were sent
---
At least once means none is lost, so some come twice. Order is another promise, and many queues do not make it, above all when several workers take messages at the same time.
:::
