---
title: "Graceful shutdown: close the door, finish the guests"
key: Shutdown
lead: You will stop your program often, at every release and every time a machine is moved. Stop it like a good shop closes. No new guests, everybody inside is served, and then the light goes out.
hook: "At eight the shop turns its sign to closed. Whoever is inside still pays and gets a bag. Nobody is pushed out."
roots: failure, change
links: "load-balancing: must hear that this copy is leaving; context: the signal arrives as a cancelled context; transactions: protect you when there is no time for a good end; releases: every release stops the old version"
terms: "signal = a short message from the system to a program; SIGTERM = the signal that asks a program to stop; SIGKILL = the signal that ends it at once, and cannot be caught; draining = finishing the work in progress without taking new work; readiness = the answer to: may I send you requests?"
docs: "http.Server.Shutdown | https://pkg.go.dev/net/http#Server.Shutdown; signal.NotifyContext | https://pkg.go.dev/os/signal#NotifyContext; Pod termination, Kubernetes | https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/"
---
```scene alt="A shop at closing time. The sign on the door says closed. Dev outside has to turn round, while Asha inside still gets a bag from Mo."
ground(204); box(104,56,206,148,'',{fill:'w'}); line(104,56,104,204,{sw:3}); box(110,76,58,26,'closed',{fill:'r',size:14}); line(139,56,139,76); const m=person(282,202,{who:'mo',look:'l',mood:'happy',pose:'give',k:.92}); person(196,202,{who:'asha',look:'r',mood:'happy',pose:'give',k:.92}); path('M228 136H250V164H228Z',{fill:'y'}); path('M233 136Q239 124 245 136',{}); clock(210,78,14,-90,150); text(262,84,'8:00',{size:15}); person(48,202,{who:'dev',look:'l',walk:true,mood:'calm',k:.92}); arrow([88,72],[12,72],{c:'dim',dash:true}); text(50,58,'tomorrow',{size:14,c:'soft'})
```

::: why
A server never comes to the end of its work by itself. There is always one more request. So the end comes from outside, and it comes while something is half done: an answer half sent, a job half finished. If the program vanishes at that moment, somebody sees an error that nobody can explain. The system therefore tells the program **before** it ends it, and gives it some seconds. What happens in those seconds is up to you.
:::

## Stop is a message | SIGTERM | please stop; SIGKILL asks nobody

When you stop a service, the system sends it the signal `SIGTERM`: please end. Ctrl+C in a terminal sends `SIGINT`, which means nearly the same. A Go program that does nothing about them ends at once, in the middle of everything. If it catches the signal and does not end in time, `SIGKILL` follows. That one never reaches the program. The system removes it.

`signal.NotifyContext` turns the signal into something you know: a [context](@context) that is cancelled.

```go run hl=2,11
// ask the system to tell us, instead of ending us
ctx, stop := signal.NotifyContext(context.Background(),
	os.Interrupt, syscall.SIGTERM)
defer stop()

go func() { // somebody stops us after a moment
	time.Sleep(50 * time.Millisecond)
	syscall.Kill(os.Getpid(), syscall.SIGTERM)
}()

<-ctx.Done() // wait here until the signal comes
fmt.Println("still alive, reason:", context.Cause(ctx))
```

## Close, then finish | Shutdown | no new requests, wait for the old ones

`Server.Shutdown` does the work of the shop. It stops listening, closes connections that are idle, and waits until the busy ones are done.

```go plain file=main.go hl=42,45,46,48,50
package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"sync/atomic"
	"syscall"
	"time"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(),
		os.Interrupt, syscall.SIGTERM)
	defer stop()

	var leaving atomic.Bool
	mux := http.NewServeMux()
	ready := func(w http.ResponseWriter, r *http.Request) {
		if leaving.Load() {
			http.Error(w, "leaving", http.StatusServiceUnavailable)
		}
	}
	slow := func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(3 * time.Second)
		fmt.Fprintln(w, "your order is saved")
	}
	mux.HandleFunc("GET /ready", ready)
	mux.HandleFunc("GET /slow", slow)
	srv := &http.Server{Addr: "localhost:8080", Handler: mux}
	go func() {
		err := srv.ListenAndServe()
		if !errors.Is(err, http.ErrServerClosed) {
			fmt.Println("server:", err)
			stop() // could not start, or broke: end the program
		}
	}()

	<-ctx.Done()
	stop() // from here on, a second signal ends us at once
	fmt.Println("server: leaving")
	leaving.Store(true)
	time.Sleep(time.Second) // time for the balancer to notice

	limit, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	err := srv.Shutdown(limit)
	fmt.Println("server: everybody served, error:", err)
}
```

Now start it, send a slow request, and stop the server while it works:

```sh run with=main.go pause=1
$ go build -o shop .
$ ./shop &
$ curl -s localhost:8080/slow &
$ kill -TERM %1
$ curl -s localhost:8080/ready
$ wait
```

The signal came in the middle of the slow request, and the customer still got the answer.

## Say it before you do it | readiness | first "send no more", then close

Why the pause of one second? The [balancer](@load-balancing) does not know that you are leaving. It asks `/ready` only now and then. If you close the door at once, it goes on sending requests to a closed door for a moment. So first answer "not ready", then wait until the balancer has seen it, and only then close. One second is short: a balancer that asks every five seconds and wants two bad answers needs at least ten.

```scene w=640 h=190 alt="A time line. At SIGTERM the server says not ready but still works. After the pause it closes the door and finishes the open requests. Then it closes the database and ends. A dashed line at the far right says SIGKILL." cap="Four steps, and all of them must fit before the last line."
line(30,110,600,110,{sw:2.4}); [[40,'SIGTERM'],[190,'door closed'],[380,'all served'],[590,'SIGKILL']].forEach(([x,t],i)=>{line(x,i===3?40:92,x,i===3?170:128,{c:i===3?'r':undefined,dash:i===3}); text(i===3?x-6:x,i===3?30:84,t,{size:14.5,anchor:i===0?'start':i===3?'end':'middle'})}); box(44,120,142,34,'say "not ready"',{fill:'y',size:14}); box(194,120,182,34,'finish the requests',{fill:'g',size:14}); box(384,120,120,34,'close the rest',{fill:'b',size:14}); text(546,142,'spare',{size:14,c:'soft'})
```

Kubernetes, a system that runs many programs on many machines, sends SIGTERM and starts to take the copy out of the list **at the same time**. It does not wait for one before the other. So some requests still arrive after the signal, and the pause is for them.

## The last seconds | an order and a limit | first what brings work, last the database

- **Order.** Stop what brings in work first, then what does the work, and last what it needs: the HTTP server, the [workers](@queues), then the database pool. The other way round, the last requests find a closed database.
- **Limit.** Give `Shutdown` a context with a deadline. A client that holds its connection for ever must not hold you. In Kubernetes the whole thing must be over in 30 seconds, if you have not set another number.

And still, the power can fail. Then there is no signal and no last second. Graceful shutdown makes the normal end pleasant. What makes the bad end **safe** are [transactions](@transactions) and jobs that come back.

::: trap main does not wait
`ListenAndServe` and `Serve` return **at once** when `Shutdown` is called, not when it is finished. If `main` ends there, the open requests die with it.

```go run
var saved atomic.Bool
srv := &http.Server{Handler: http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(300 * time.Millisecond)
		saved.Store(true)
	})}
ln, _ := net.Listen("tcp", "localhost:0")
go http.Get("http://" + ln.Addr().String())
go func() {
	time.Sleep(100 * time.Millisecond)
	srv.Shutdown(context.Background())
}()

fmt.Println(srv.Serve(ln))
fmt.Println("order saved:", saved.Load())
```

So `main` waits for `Shutdown`, and the server runs in the other goroutine, as in the program above.
:::

::: predict The download
A customer loads a file of two gigabytes, which takes ten minutes. You release a new version. `Shutdown` has a limit of 10 seconds. What happens to the download?
---
After 10 seconds `Shutdown` gives up and returns `context deadline exceeded`. The program ends, and the download breaks. You cannot wait ten minutes at each release. So long things need another way to survive: the browser asks for the rest of the file from where it stopped, or the file comes from a separate store that is not released every day.
:::

::: exercise Workers go home too
Four workers take jobs from a channel. On the signal, each one finishes the job in its hand and takes no new one. Write the loop of the worker. The context tells it when to go home.
---
```go run hl=3,7,9
func worker(ctx context.Context, jobs <-chan int, done *atomic.Int64) {
	for {
		if ctx.Err() != nil {
			return // checked first: no new job after the signal
		}
		select {
		case <-ctx.Done():
			return
		case <-jobs:
			time.Sleep(20 * time.Millisecond) // the job is not cut off
			done.Add(1)
		}
	}
}

jobs := make(chan int, 1000)
for i := range 1000 {
	jobs <- i
}
ctx, cancel := context.WithTimeout(context.Background(),
	50*time.Millisecond) // stands for the signal
defer cancel()
var done atomic.Int64
var wg sync.WaitGroup
for range 4 {
	wg.Go(func() { worker(ctx, jobs, &done) })
}
wg.Wait()
fmt.Println("every job is finished or still waiting:",
	int(done.Load())+len(jobs) == 1000)
```

When both cases of a `select` are ready, Go chooses one at random. The check at the top keeps a worker from picking up one new job after another by chance. What still waits in the channel must be in a place that lasts, like a [table](@queues).
:::

::: quiz In which order do you stop?
- [x] Say "not ready", stop taking requests, finish the open ones, close the database
- [ ] Close the database, finish the open requests, say "not ready"
- [ ] End the program at once, the balancer will repair it
---
Each step takes away something that only the earlier ones needed. If the database is closed first, the requests that you wanted to save will fail.
:::
