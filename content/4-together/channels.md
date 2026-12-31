---
title: "Channels: hand it over"
key: Channel
lead: A channel passes values from one goroutine to another. Without a buffer, both have to be there at the same moment. With a buffer, there is a small shelf between them.
hook: "Without a shelf, you must meet to hand over a parcel. With a shelf, you can put it down and go."
roots: many
links: "data-races: who holds the value owns it, so nobody shares; mutex: the other way, when the data stays in one place; select: waiting for several channels; queues: the same shelf, between machines; goroutine-leaks: when nobody ever comes to the meeting"
terms: "channel = a typed connection through which goroutines send and receive values; unbuffered channel = a channel with no room, where sender and receiver wait for each other; buffered channel = a channel with room for a fixed number of values; closing a channel = saying that no more values will come"
docs: "Channel types, Go specification | https://go.dev/ref/spec#Channel_types; Channels, Effective Go | https://go.dev/doc/effective_go#channels"
---
```scene alt="Dev and Asha meet in the middle. Dev hands over a parcel, and for a moment both have a hand on it."
ground(204); person(92,202,{who:'dev',look:'r',mood:'happy',hr:[134,132]}); person(228,202,{who:'asha',look:'l',mood:'happy',hr:[186,132]}); box(134,110,52,44,'',{fill:'y'}); line(160,110,160,154); line(134,132,186,132); path('M160 110C150 96 142 104 160 110C178 96 170 104 160 110'); arrow([134,76],[186,76]); text(160,64,'now',{size:15});
```

::: why
With a [lock](@mutex), the data lies in one place and the goroutines take turns. There is another way to keep two from touching the same thing: only one of them has it. When you give a parcel to somebody, you no longer have it, and there is nothing to argue about. For this the two must also agree on a moment, because you cannot take what is not there yet. So a hand-over does two things at once: it moves a value, and it makes one wait for the other.
:::

## A meeting | unbuffered | both must be there at the same moment

```go run vary type
parcel := make(chan string)

go func() {
	start := time.Now()
	parcel <- "books" // send: wait until somebody takes it
	fmt.Println("handed over after", time.Since(start).Round(10*time.Millisecond))
}()

time.Sleep(100 * time.Millisecond)
fmt.Println("got", <-parcel) // receive: wait until something comes
time.Sleep(10 * time.Millisecond)
```

`make(chan string)` makes a channel for strings. The arrow shows the way of the value: `parcel <- x` sends into the channel, `<-parcel` receives from it. The sender was ready at once and had to wait 100 ms, because nobody was there to take the parcel.

What was written before the send is sure to be seen after the receive. So a goroutine can fill a map, send it away and let go of it, with no lock.

## A shelf | buffered | send waits when full, receive when empty

`make(chan int, 2)` has room for two values. As long as there is room, the sender puts a value down and goes on. The first one in is the first one out.

::: watch Two places on the shelf
```go run
shelf := make(chan int, 2)
shelf <- 10
shelf <- 20
first := <-shelf
shelf <- 30
fmt.Println(first, <-shelf, <-shelf)
```
@ 1 | len(shelf), cap(shelf) | An empty shelf with two places.
@ 2 | len(shelf) | One value, and nobody has to be there to take it.
@ 3 | len(shelf) | Full. One more send would wait here.
@ 4 | first, len(shelf) | The oldest comes out first, and there is room again.
@ 5 | len(shelf) | Full again.
:::

::: sim channel Fill the shelf
Send and receive on a channel with a few places. See which side has to wait, and when.
:::

A shelf makes up for small differences in speed. It does not make a slow receiver faster: if values keep coming too quickly, every shelf is full in the end. Start without a buffer, and choose a size only if you can say why.

## No more to come | close and range | the sender closes, range ends

`close(ch)` says that no more values will follow. What is still on the shelf can be taken. A `for range` over the channel takes everything and ends after the last one.

```go run
func orders(dishes []string) <-chan string {
	out := make(chan string)
	go func() {
		defer close(out)
		for _, d := range dishes {
			out <- d
		}
	}()
	return out
}

for dish := range orders([]string{"soup", "rice", "tea"}) {
	fmt.Println("cook", dish)
}
fmt.Println("kitchen closed")
```

`<-chan string` in the result means "you may only receive". The compiler then stops the receiver from sending or closing by mistake.

**Only the sender closes**, because only the sender knows that nothing more will come. With several senders, one goroutine waits for all of them and then closes, as you will see with [worker pools](@worker-pools). You close a channel when somebody needs to know, not to clean up. An open channel that nobody uses is collected like all other [memory](@garbage-collector).

## What each state does | nil, open, closed | nil waits for ever, closed answers at once

| | send | receive | close |
|---|---|---|---|
| **nil** (never made) | waits for ever | waits for ever | panic |
| **open** | waits if there is no room | waits if there is nothing | fine |
| **closed** | panic | takes what is left, then zero values at once | panic |

After the end, a receive gives the zero value without waiting. A second result tells you whether it is real:

```go run
ch := make(chan int, 1)
ch <- 0
close(ch)

n, ok := <-ch
fmt.Println(n, ok)
n, ok = <-ch
fmt.Println(n, ok)
```

Closing is seen by **all** receivers at once. That makes a closed channel a good signal to many: "stop now".

::: trap Waiting for a meeting with yourself
```go panic="all goroutines are asleep - deadlock!"
ch := make(chan int)
ch <- 1
fmt.Println(<-ch)
```

The send waits until somebody receives. The receive is on the next line, and the program never gets there. Go sees that nobody is left who could help, and stops. The message in brackets, `chan send`, says what the goroutine was waiting for. The two sides of an unbuffered channel belong in two goroutines.
:::

::: predict What comes out?
```go run
ch := make(chan string, 3)
ch <- "a"
ch <- "b"
close(ch)
fmt.Println(<-ch, <-ch)
fmt.Printf("%q\n", <-ch)
```
---
Closing does not empty the shelf: `a` and `b` are still delivered. The third receive finds the channel empty and closed, so it returns at once with the zero value, an empty string.
:::

::: exercise A small assembly line
Write `double(in <-chan int) <-chan int`. It starts a goroutine that receives each number, sends it on doubled, and closes its output when the input ends. Connect two of them.
---
```go run
func double(in <-chan int) <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		for n := range in {
			out <- n * 2
		}
	}()
	return out
}

numbers := make(chan int)
go func() {
	defer close(numbers)
	for n := range 4 {
		numbers <- n
	}
}()

for n := range double(double(numbers)) {
	fmt.Println(n)
}
```

Each stage has one input and one output, and the end travels through the line from close to close. This form is called a pipeline.
:::

::: quiz Who should close a channel?
- [x] The sender, when nothing more will be sent
- [ ] The receiver, when it has seen enough
- [ ] Nobody, unless memory is short
---
A send on a closed channel panics, so closing is safe only for the one who knows that no send will follow. A receiver that wants to stop early needs another signal: that is [context](@context).
:::
