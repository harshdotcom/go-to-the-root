---
title: "Timeouts: silence is not an answer"
key: Timeout
lead: A program that waits for another one may wait for ever, because nobody tells it that nothing will come. Give every wait an end, and hand the time that is left to the next step.
hook: "Meera has waited at the bus stop since the morning. No bus and no sign say that the line was closed last year."
roots: failure, distance
links: "context: carries the deadline from function to function; latency: the tail tells you how long is long enough; littles-law: each wait keeps a goroutine and a connection busy; retries: what to do after the time is up"
terms: "timeout = the longest time you are ready to wait for one step; deadline = the moment at which the time is up; budget = the time for the whole request, shared by its steps"
docs: "http.Server | https://pkg.go.dev/net/http#Server; Go Concurrency Patterns: Context | https://go.dev/blog/context; Timeouts, retries, and backoff with jitter | https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"
---
```scene alt="Meera sits at a bus stop, asleep. A spider web hangs at the sign. The moon is out, and a clock shows that a long time has passed."
ground(204); line(236,204,236,58,{sw:3.4}); ring(236,44,22,22,{fill:'y'}); text(236,49,'BUS',{size:14}); path('M236 74L266 104M236 90L252 106M236 104H268M246 84Q242 96 246 104M256 94Q250 100 252 104',{c:'dim',sw:1.5}); box(60,160,96,8,'',{fill:'s',r:2}); line(70,168,70,204); line(146,168,146,204); person(98,202,{who:'meera',look:'r',sit:true,mood:'asleep'}); clock(286,40,17,120,-20); path('M20 36A14 14 0 1 0 34 54A12 12 0 0 1 20 36Z',{fill:'w'}); text(200,196,'...',{size:20,c:'soft'}); text(150,36,'still nothing',{size:14,c:'soft'})
```

::: why
When a function returns, you know what happened. When another **machine** does not answer, you know nothing. It may be dead, it may be slow, or a cable may be out, and all three are the same silence. Silence never says "I am finished". Meanwhile your side holds a goroutine, a connection and a person who is looking at an empty page. So the one who waits must decide when to stop, because nobody else can.
:::

## No limit means for ever | every wait ends | a wait without a limit is a bug

Here is a server that accepts a request and then never answers. `http.Get` has **no time limit**, so it would hang here. A client with a `Timeout` gives up:

```go run type hl=6
mute := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		<-r.Context().Done() // never answers
	}))
defer mute.Close()
client := &http.Client{Timeout: 200 * time.Millisecond}

start := time.Now()
_, err := client.Get(mute.URL)
var netErr net.Error
fmt.Println("timeout:", errors.As(err, &netErr) && netErr.Timeout())
fmt.Println("waited less than 1 s:", time.Since(start) < time.Second)
```

`Client.Timeout` covers the whole trip: connecting, sending, waiting, and reading the body. Look for the other waits in your program too: a query, a lock, a full channel, a connection from the [pool](@go-and-sql).

## Hand on what is left | a budget | each step gets the time that remains

The person waits for the whole page, not for one step. So give the request **one** budget at the door, and put it into the [context](@context). Every step below gets the same context, and with it the time that is left.

```go run hl=12
func step(ctx context.Context, name string, need time.Duration) error {
	select {
	case <-time.After(need): // stands for a query or a call
		fmt.Println(name, "ok")
		return nil
	case <-ctx.Done():
		return fmt.Errorf("%s: %w", name, ctx.Err())
	}
}

func page(parent context.Context) error {
	ctx, cancel := context.WithTimeout(parent, 250*time.Millisecond)
	defer cancel()
	for _, name := range []string{"user", "orders", "prices", "news"} {
		if err := step(ctx, name, 100*time.Millisecond); err != nil {
			return err
		}
	}
	return nil
}

fmt.Println(page(context.Background()))
```

No single step was slow. The sum was too long, and the third step was stopped in the middle. The fourth was never started. A limit of 250 ms for **each** step would not have noticed anything.

In real code the context goes into `http.NewRequestWithContext` and `db.QueryContext`. Start from `r.Context()`, which also ends when the client goes away.

## Strangers can be slow too | server limits | an open connection costs you, not them

Anyone may open a connection and then send one byte in a minute. If your server waits, some thousand such connections fill it, with no real work done. `http.ListenAndServe` sets no limits, so make your own `Server`.

```go run hl=2
srv := &http.Server{
	ReadHeaderTimeout: 200 * time.Millisecond,
	Handler:           http.NotFoundHandler(),
}
ln, err := net.Listen("tcp", "localhost:0")
if err != nil {
	panic(err)
}
go srv.Serve(ln)
defer srv.Close()

conn, err := net.Dial("tcp", ln.Addr().String())
if err != nil {
	panic(err)
}
fmt.Fprint(conn, "GET / HTTP/1.1\r\nHost: shop") // and never the rest
start := time.Now()
io.Copy(io.Discard, conn) // returns when the server hangs up
fmt.Println("server hung up in less than 1 s:",
	time.Since(start) < time.Second)
```

| field | ends the wait for |
|---|---|
| `ReadHeaderTimeout` | the request line and the headers |
| `ReadTimeout` | the whole request with its body |
| `WriteTimeout` | writing the answer |
| `IdleTimeout` | the next request on an open connection |

The two lines worth having in every server are `ReadHeaderTimeout` and `IdleTimeout`. The others also cut off honest large uploads and downloads, so choose them for your case.

## How long is long enough? | measure the tail | the limit sits above the slowest normal

Too short, and you stop requests that were about to succeed. Too long, and the limit does not protect you. Do not guess. Decide how many good requests you are ready to cut off, say 1 in 1000, and take that [percentile](@latency) of the measured times: p99.9. This is how Amazon describes its own way of choosing. Add some room, and look again when the system changes.

::: trap The work goes on
The client gave up, but does the server know? Only if you hand on the context.

```go run hl=5
var steps atomic.Int64
srv := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		for range 5 {
			time.Sleep(50 * time.Millisecond) // does not look at r.Context()
			steps.Add(1)
		}
	}))
client := &http.Client{Timeout: 80 * time.Millisecond}
_, err := client.Get(srv.URL)
fmt.Println("client gave up:", err != nil)
srv.Close() // waits for the handler
fmt.Println("steps done for nobody:", steps.Load())
```

Go ends the context of the request when the client disconnects. It cannot stop your code. Code that does not look at the context works on, for nobody. The same is true for `WriteTimeout`: it closes the connection, not the handler.
:::

::: predict The inner one is longer
A page has a budget of 2 seconds. Inside, a call to the price service has its own timeout of 5 seconds, and it is made without the context of the page. The price service hangs. What happens?
---
The person gets an error after 2 seconds, and the call hangs on for 3 more. In a busy minute, each request leaves such a leftover behind, and [the number inside](@littles-law) grows. An inner limit must be shorter than the outer one. With one context handed down, this is always so: `context.WithTimeout` never gives more time than the parent has.
:::

::: exercise Ask with an end
Write `ask(ctx context.Context, work func() string) (string, error)`. It runs `work` in a goroutine and returns its result, or the error of the context if that comes first. No goroutine may hang for ever.
---
```go run hl=2
func ask(ctx context.Context, work func() string) (string, error) {
	result := make(chan string, 1) // room for one: the sender never waits
	go func() { result <- work() }()
	select {
	case s := <-result:
		return s, nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

ctx, cancel := context.WithTimeout(context.Background(),
	100*time.Millisecond)
defer cancel()
fmt.Println(ask(ctx, func() string { return "tea" }))
fmt.Println(ask(ctx, func() string {
	time.Sleep(time.Second)
	return "too late"
}))
```

Without the room for one value, the goroutine would wait for a reader that has left. That is a [leak](@goroutine-leaks). Note that `work` itself still runs to its end; it would need the context too.
:::

::: quiz A call to a payment service ends with a timeout. What do you know?
- [x] Only that no answer came in time
- [ ] The payment was not made
- [ ] The payment service is down
---
The payment may have been made, with the answer lost or late. That is why the next step is not "pay again", but "pay again with [the same key](@idempotency)".
:::
