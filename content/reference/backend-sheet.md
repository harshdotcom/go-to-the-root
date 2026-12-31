---
title: The backend on one page
lead: The questions to ask of any system, in the order of the map. Good for a design, a review, or a quiet minute before something goes live.
---
## Seven questions for any design

One for each of the [seven facts](@seven-roots).

| Fact | Ask |
| --- | --- |
| It is all bytes | How large is one item, and how many are there? Does it fit in memory? |
| Code changes | Who will change this next, and what can they change without asking? |
| Distance takes time | How many trips are there for one request? Which of them could go away? |
| Many at once | What happens if two people do this in the same second? |
| Parts fail | What does the user see when this part is down, or slow? |
| Memory forgets | Where is the truth? What is lost if the plug is pulled now? |
| You do not know who is asking | Who may do this? Where is that checked? |

## The promise

[resources](@resources), [methods](@safe-methods), [status codes](@status-codes), [idempotency](@idempotency)

| Request | Repeat it safely? | Good answers |
| --- | --- | --- |
| `GET /orders?after=...` | yes | 200 |
| `GET /orders/7` | yes | 200, 404 |
| `POST /orders` | only with an idempotency key | 201, 400, 409, 422 |
| `PUT /orders/7` | yes | 200, 204, 404 |
| `DELETE /orders/7` | yes | 204, 404 |
| any | | 401 who are you, 403 not for you, 429 slow down, 500 our fault, 503 not now |

## Every request has these

- a number in the [log](@logging), passed on to the next service
- a [limit](@requests-responses) on the size of the body, and [checked input](@validation)
- a [time limit](@timeouts), shorter at each step inwards
- a check that this person [may](@permissions) touch this item
- an [error answer](@error-answers) that tells the client enough and a stranger nothing

## The data

- One fact in [one place](@tables-keys), and the database refuses what must never be true.
- Values go in as `$1`, never by [building strings](@injection).
- What must happen together is in one short [transaction](@transactions), with no call to another machine inside.
- Read, think, write is a [lost update](@isolation) waiting to happen. Use one statement, a lock, or a version.
- An [index](@indexes) for each question that is asked often, checked with [EXPLAIN](@query-plans).
- Changes to tables go in [two steps](@migrations): add first, remove much later.

## Sums worth doing by hand

[latency](@latency), [Little's law](@littles-law), [caching](@caching), [error budget](@metrics-traces)

```go run
// Little's law: how many are inside at once?
perSecond, held := 200.0, 0.040
fmt.Printf("connections in use: %.0f\n", perSecond*held)

// What does the cache leave for the database?
fmt.Printf("misses at 95%%: %.0f a second\n", perSecond*(1-0.95))

// Five parts in a row, each up 99.9% of the time
up := math.Pow(0.999, 5)
fmt.Printf("all five up: %.2f%%\n", up*100)

// How long may it be down in 30 days at 99.9%?
month := 30 * 24 * time.Hour
fmt.Println("budget:", time.Duration(float64(month)*0.001).Round(time.Second))

// A request a second is how many a day?
fmt.Println("a day:", int(24*time.Hour/time.Second))
```

## When it has to grow

Take them in this order, and stop as soon as it is enough.

1. [Measure](@metrics-traces). Find the one step that takes the time.
2. Ask less often: fix the [N + 1](@n-plus-one), add the [index](@indexes).
3. Make the program [stateless](@stateless) and run [more copies](@load-balancing).
4. Do it [later](@queues), if nobody is waiting for it.
5. Keep a [copy near](@caching), and decide how [old](@stale-caches) it may be.
6. Read from [replicas](@replication).
7. [Split](@sharding) the data. This is the step that is hardest to undo.

## Before it goes live

- `SIGTERM` leads to a [clean end](@graceful-shutdown), and "ready" is false first.
- Every call out has a [time limit](@timeouts), and only safe calls are [repeated](@retries), with a random pause.
- [Too many requests](@rate-limits) get a quick no.
- [Passwords](@passwords) are hashed slowly, [sessions](@sessions-tokens) can be ended, and no [secret](@containers) is in the image or the log.
- Someone is told when [users feel it](@metrics-traces), and not before.
- The way [back](@releases) to the last version is known, and has been tried.
