---
title: "Worker pools: many jobs, few hands"
key: Worker pool
lead: Goroutines are cheap, but what they use is not. A pool sets how many jobs run at the same time, however many are waiting.
hook: "A hundred customers, two counters, one line. Nobody opens a hundred counters."
roots: many, failure
links: "channels: the line in front of the counters; littles-law: how many counters you need; queues: the same line, kept on another machine; go-and-sql: a pool of database connections; rate-limits: the same protection, seen from the other side"
terms: "worker = a goroutine that takes one job after another from a channel; fan out = several goroutines read from one channel; fan in = the results of several goroutines come together in one channel; semaphore = a fixed number of tokens, where you need one to go on"
docs: "Pipelines and cancellation | https://go.dev/blog/pipelines; Channels, Effective Go | https://go.dev/doc/effective_go#channels"
---
```scene alt="Two workers behind a counter with two windows. One line of customers waits in front, and the next one goes to the window that gets free."
ground(204); box(196,36,112,166,'',{fill:'s',r:3}); box(206,48,60,62,'',{fill:'w',r:2}); box(206,128,60,62,'',{fill:'w',r:2}); const f=(x,y,c)=>{ring(x,y,13,13); path(`M${x-13} ${y-4}C${x-13} ${y-19} ${x+13} ${y-19} ${x+13} ${y-4}Z`,{fill:c}); dot(x-6,y+2,1.8); dot(x-1,y+2,1.8); path(`M${x-9} ${y+7}Q${x-4} ${y+10} ${x+1} ${y+7}`,{sw:1.6}); path(`M${x-14} 0`)}; f(238,88,'y'); f(238,168,'y'); box(188,108,26,8,'',{fill:'w',r:2}); box(188,188,26,8,'',{fill:'w',r:2}); person(28,202,{who:'zoya',look:'r',k:.82}); person(76,202,{who:'dev',look:'r',k:.82}); person(124,202,{who:'tara',look:'r',k:.82,mood:'happy'}); arrow([146,120],[184,90],{bend:-.2}); arrow([150,150],[184,164],{bend:.2,dash:true}); text(74,76,'one line',{size:15})
```

::: why
You can start a hundred thousand [goroutines](@goroutines). But each job uses something that is limited: a connection to the database, an open file, memory, a core, the patience of another server. If all jobs start at once, they do not all go fast. They fight for the same few things, and some break. So the number of jobs that wait may be large. The number of jobs that **run** must be chosen by you.
:::

## A few workers, one line | fan out | n goroutines take from one channel

```go run vary type hl=7
jobs := make(chan string)
var wg sync.WaitGroup

for id := range 2 {
	wg.Go(func() {
		// take the next job until the line is closed
		for job := range jobs {
			time.Sleep(20 * time.Millisecond)
			fmt.Println("worker", id, "did", job)
		}
	})
}

for _, job := range []string{"a", "b", "c", "d", "e"} {
	jobs <- job
}
close(jobs) // no more jobs: the workers go home
wg.Wait()
```

Each value on the channel goes to **one** worker, whichever is free. The channel has no buffer, so the loop that hands out the jobs is slowed down to the speed of the workers. That is good: the work does not pile up in memory.

## Bring the results together | fan in | close after the last worker is done

```scene w=640 h=190 alt="A line of jobs leads into three workers. The results of all three come together in one line that main reads." cap="Fan out, then fan in."
cells(16,78,['5','4','3'],{cw:36,h:34,fill:'y'}); text(70,136,'jobs',{size:15}); for (const [i,y] of [18,78,138].entries()) {box(236,y,110,36,'worker '+(i+1),{fill:'b',size:14}); arrow([130,95],[230,y+18]); arrow([350,y+18],[446,95])} cells(452,78,['4','1'],{cw:36,h:34,fill:'g'}); text(488,136,'results',{size:15}); arrow([528,95],[566,95]); box(570,74,60,42,'main',{mono:true,fill:'w',size:14})
```

The results go into a second channel. Who may close it? Not a single worker, because the others may still be sending. So one more goroutine waits for all workers, and then closes:

```go run hl=18-21
jobs, results := make(chan int), make(chan int)

go func() {
	defer close(jobs)
	for n := 1; n <= 10; n++ {
		jobs <- n
	}
}()

var wg sync.WaitGroup
for range 3 {
	wg.Go(func() {
		for n := range jobs {
			results <- n * n
		}
	})
}
go func() {
	wg.Wait()
	close(results)
}()

sum := 0
for r := range results {
	sum += r
}
fmt.Println(sum)
```

The results arrive in any order. If the order matters, send the number of the job along, or write into [slots](@waiting).

## A bowl of tokens | semaphore | take a place, work, give it back

Often you do not need lasting workers, only a limit. A buffered channel can do that, and its free places are the tokens. Each goroutine fills a place before it works, and frees it after. When the channel is full, the next one waits.

```go run hl=1,13-14
tokens := make(chan struct{}, 3)
var mu sync.Mutex
running, most := 0, 0
note := func(change int) {
	mu.Lock()
	defer mu.Unlock()
	running += change
	most = max(most, running)
}
var wg sync.WaitGroup
for range 20 {
	wg.Go(func() {
		tokens <- struct{}{}
		defer func() { <-tokens }()

		note(+1)
		time.Sleep(5 * time.Millisecond)
		note(-1)
	})
}
wg.Wait()
fmt.Println("most at the same time:", most)
```

`struct{}` is a value of size zero: only its presence counts. The errgroup from the lesson on [waiting](@waiting) has this built in: `g.SetLimit(3)`. With errors to bring home, it is the shortest way.

## How many? | the scarce thing | count what the jobs use up

- **The jobs calculate.** More workers than cores bring nothing. `runtime.GOMAXPROCS(0)` tells you how many run at the same moment.
- **The jobs wait** for others. Then the other side sets the limit: how many connections does the database allow, how many requests does the service accept?

Begin with a small number, [measure](@latency), and raise it as long as the whole gets faster. Write a comment next to the number that says where it comes from.

::: trap Nobody takes the results
```go panic="all goroutines are asleep - deadlock!" vary
results := make(chan int)
var wg sync.WaitGroup
for n := range 3 {
	wg.Go(func() { results <- n })
}
wg.Wait() // waits for the workers
for range 3 {
	fmt.Println(<-results)
}
```

The workers wait until somebody takes their results. `main` takes them only after all workers are done. Each waits for the other. Read **while** they work, and let another goroutine do the `Wait` and the `close`.
:::

::: predict How long does it take?
Twelve jobs, each waits 100 ms. How long do they take with 1 worker, with 4 workers and with 100 workers, if nothing else limits them?
---
About 1200 ms, 300 ms and 100 ms. With 4 workers there are three rounds of four. With 100 workers, 88 have nothing to do, and the time of a single job is the floor. If the jobs were calculations on 4 cores, 100 workers would be no better than 4.
:::

::: exercise A function you can use again
Write `forEach[T any](limit int, items []T, do func(T))`. It calls `do` for each item, at most `limit` at the same time, and returns when all are done.
---
```go run
func forEach[T any](limit int, items []T, do func(T)) {
	tokens := make(chan struct{}, limit)
	var wg sync.WaitGroup
	for _, x := range items {
		tokens <- struct{}{}
		wg.Go(func() {
			defer func() { <-tokens }()
			do(x)
		})
	}
	wg.Wait()
}

var sum atomic.Int64
forEach(2, []int{1, 2, 3, 4}, func(n int) { sum.Add(int64(n)) })
fmt.Println(sum.Load())
```

The token is taken **before** the goroutine starts. So a list of a million items does not make a million goroutines that wait.
:::

::: quiz Three workers send results into one channel. Who closes it?
- [ ] The worker that finishes first
- [x] A goroutine that has waited for all three
- [ ] The reader, after the last result
---
A send on a closed channel panics. Only when all senders are done is it safe to close, and only someone who waited for all of them knows that.
:::
