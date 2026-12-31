---
title: "Context: when to stop"
key: Context
lead: A context travels with a piece of work through all functions that take part in it. It carries one message to them all, that the work is no longer wanted.
hook: "One whistle, and everybody on the field stops. But only those who listen for it."
roots: failure, distance
links: "select: ctx.Done is one more case; timeouts: a time limit for every call to another machine; requests-responses: each web request brings its own context; go-and-sql: a query stops when its context does; graceful-shutdown: the whole server is told to stop"
terms: "context = a value that carries a stop signal, a deadline and data of one request through the calls; cancel = to say that the work is no longer wanted; deadline = the moment after which nobody wants the answer; cause = the error that says why a context was cancelled"
docs: "Package context | https://pkg.go.dev/context; Code review comments: Contexts | https://go.dev/wiki/CodeReviewComments#contexts"
---
```scene alt="Tara blows a whistle. Three children who were running on a field stop at the same moment."
ground(204); person(56,202,{who:'tara',look:'r',hr:[82,108]}); path('M80 104H96V112H88A7 7 0 1 1 80 108Z',{fill:'y'}); for (const [r,d] of [[14,0],[24,0],[34,0]]) path(`M${98+r*.7} ${106-r*.6}Q${98+r} 106 ${98+r*.7} ${106+r*.6}`,{c:'r'}); person(168,202,{who:'om',look:'l',pose:'stop',mood:'oh',k:.95}); person(226,202,{who:'zoya',look:'l',pose:'stand',mood:'oh',k:.74}); person(282,202,{who:'ravi',look:'l',pose:'shrug',mood:'oh',k:.74}); text(108,60,'stop!',{size:18,c:'r'})
```

::: why
A user opens a page and closes it after a second. Behind the page, three services and a database are still busy with an answer that nobody will read. Every step is far away from the person who gave up, and each of them would happily work to the end. Work that nobody wants takes the place of work that somebody waits for. So the news "no longer needed" has to reach every function that is involved, however deep it is.
:::

## One signal for all | cancel | closes ctx.Done() for everyone below

```go run type hl=4,12,17
func search(ctx context.Context, place string) {
	for {
		select {
		case <-ctx.Done():
			return // no longer wanted
		case <-time.After(10 * time.Millisecond):
			// look in the next corner of place
		}
	}
}

ctx, cancel := context.WithCancel(context.Background())
var wg sync.WaitGroup
for _, place := range []string{"attic", "cellar", "garden"} {
	wg.Go(func() { search(ctx, place) })
}
cancel()
wg.Wait()
fmt.Println("all stopped:", ctx.Err())
```

`context.Background()` is the empty context at the root, usually made in `main`. `WithCancel` makes a child of it, and a function `cancel`. When you call `cancel`, the channel `ctx.Done()` is closed, and [a closed channel](@channels) is seen by everyone at once.

Contexts form a tree. A cancel goes **down** to all children, never up.

```scene w=640 h=200 alt="A tree of contexts. Background at the top left, then a request with a limit of two seconds. Below the request hang the database query and the call to a price service. The request is crossed out, and with it both children. Another request next to it goes on." cap="The first request is cancelled, and with it all that belongs to it."
box(20,76,120,40,'Background',{mono:true,size:14,fill:'w'}); box(210,26,140,40,'request 1',{fill:'r'}); box(210,136,140,40,'request 2',{fill:'g'}); arrow([142,90],[206,50]); arrow([142,104],[206,152]); box(440,8,150,34,'database query',{fill:'r',size:14}); box(440,54,150,34,'price service',{fill:'r',size:14}); box(440,139,150,34,'database query',{fill:'g',size:14}); arrow([354,42],[436,26],{c:'r'}); arrow([354,50],[436,70],{c:'r'}); arrow([354,156],[436,156]); cross(608,25,7); cross(608,71,7); tick(608,156,8)
```

## A limit in time | deadline | the child can only be shorter

`WithTimeout` cancels by itself when the time is up. The error then says which of the two it was.

```go run hl=1-2
ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
defer cancel()

answer := make(chan string, 1)
go func() {
	time.Sleep(200 * time.Millisecond)
	answer <- "42"
}()

select {
case a := <-answer:
	fmt.Println(a)
case <-ctx.Done():
	fmt.Println("gave up:", ctx.Err())
	fmt.Println(errors.Is(ctx.Err(), context.DeadlineExceeded))
}
```

Always write `defer cancel()` on the next line, also with a timeout. It frees the timer as soon as the work is done. If you forget it, `go vet` complains.

## Pass it on, and listen | first argument | ctx goes in first, and long work checks it

By habit, a context is the **first parameter**, is called `ctx`, and is not stored in a struct. Every function that waits or works for long takes one and hands it to the next. The standard library does the same: a [web request](@http-client) and a [database query](@go-and-sql) both accept a context.

Code that only calculates has no channel to wait for. It asks now and then:

```go run hl=4-6
func sum(ctx context.Context, n int) (int, error) {
	total := 0
	for i := range n {
		if i%1_000_000 == 0 && ctx.Err() != nil {
			return 0, fmt.Errorf("sum stopped: %w", ctx.Err())
		}
		total += i
	}
	return total, nil
}

ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
defer cancel()
fmt.Println(sum(ctx, 1_000))
fmt.Println(sum(ctx, 1_000_000_000_000))
```

## Values, with care | only request data | who asks, not what the function needs

A context can also carry a value, for things that belong to the **request** and that most functions only pass through: a request number for the [log](@logging), or who is signed in.

```go run
type key struct{} // a type of our own, so nobody else has this key

func withID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, key{}, id)
}

func requestID(ctx context.Context) string {
	id, _ := ctx.Value(key{}).(string)
	return id
}

ctx := withID(context.Background(), "r-17")
fmt.Println(requestID(ctx))
fmt.Printf("%q\n", requestID(context.Background()))
```

Do not hide what a function needs in there. A database or an amount belongs in the parameters, where the compiler checks it and the reader sees it.

::: trap Cancel asks, it does not force
```go run vary
func stubborn(ctx context.Context) string {
	time.Sleep(100 * time.Millisecond) // never looks at ctx
	return "done anyway"
}

ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
defer cancel()

start := time.Now()
fmt.Println(stubborn(ctx), time.Since(start).Round(10*time.Millisecond))
fmt.Println(ctx.Err())
```

Nothing in Go can stop another goroutine from outside. The context was cancelled after 10 ms, and `stubborn` slept on. A function that takes a `ctx` and does not use it makes a promise that it does not keep.
:::

::: deep Why was it stopped?
`ctx.Err()` knows only two answers, `context.Canceled` and `context.DeadlineExceeded`. If you want to know more, give a reason:

```go run
ctx, cancel := context.WithCancelCause(context.Background())
cancel(errors.New("the user closed the page"))
fmt.Println(ctx.Err())
fmt.Println(context.Cause(ctx))
```

For time limits there is `context.WithTimeoutCause`.
:::

::: predict Which limit wins?
```go run
outer, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
defer cancel()
inner, cancel2 := context.WithTimeout(outer, time.Hour)
defer cancel2()

<-inner.Done()
fmt.Println("inner:", inner.Err())
```
---
The outer one. A child can shorten the time and never lengthen it, because a cancel goes down to all children. If the whole request has 2 seconds, no step inside it can take an hour. The program ends after 20 ms.
:::

::: exercise A sleep that can be woken
`time.Sleep` does not listen to a context. Write `sleep(ctx context.Context, d time.Duration) error`. It returns nil after `d`, or the error of the context if that is cancelled first.
---
```go run
func sleep(ctx context.Context, d time.Duration) error {
	select {
	case <-time.After(d):
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

ctx, cancel := context.WithCancel(context.Background())
fmt.Println(sleep(ctx, 10*time.Millisecond))
cancel()
fmt.Println(sleep(ctx, time.Hour))
```

You will need this function again when you [try a failed call once more](@retries) after a pause.
:::

::: quiz A request is cancelled. What happens to a function that got its context?
- [ ] Go stops the function at the next line
- [x] Nothing, unless the function looks at the context
- [ ] It panics with `context.Canceled`
---
A context is a signal, not a force. The function must wait on `ctx.Done()`, ask `ctx.Err()`, or hand the context to a call that does.
:::
