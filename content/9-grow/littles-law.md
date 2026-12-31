---
title: "Little's law: how many are inside?"
key: Little's law
lead: How many requests are in your server right now? It depends on two things only, how fast they arrive and how long each one stays. One multiplication gives you the size of every waiting room.
hook: "Two guests come in each minute and each stays five minutes, so there are ten cups on the tables."
roots: many
links: "goroutines: one for each request inside; go-and-sql: the pool is a room with a fixed number of chairs; worker-pools: the number of workers is the number of chairs; rate-limits: what to do when the room is full"
terms: "throughput = how many are finished in a second; arrival rate = how many come in a second; utilisation = the part of the time in which a worker is busy; Little's law = average number inside = arrival rate times average stay"
docs: "Little's Law as Viewed on Its 50th Anniversary | https://people.cs.umass.edu/~emery/classes/cmpsci691st/readings/OS/Littles-Law-50-Years-Later.pdf; Managing connections | https://go.dev/doc/database/manage-connections"
---
```scene alt="A small tea shop. Two people walk in at the door each minute. Inside are ten cups. A sign says: each stays five minutes."
ground(204); box(108,58,204,146,'',{fill:'w'}); path('M100 58H320L308 38H112Z',{fill:'y'}); text(210,54,'tea shop',{size:14}); person(28,202,{who:'dev',look:'r',walk:true,k:.72}); person(72,202,{who:'zoya',look:'r',walk:true,k:.72}); text(52,86,'2 each',{size:14}); text(52,103,'minute',{size:14}); for(let i=0;i<10;i++){const x=134+(i%5)*38,y=104+Math.floor(i/5)*48; path(`M${x-9} ${y}H${x+9}L${x+6} ${y+16}H${x-6}Z`,{fill:'y'}); path(`M${x+9} ${y+3}q7 3 -1 9`)} text(210,190,'5 minutes each',{size:14})
```

::: why
A server is a room. Requests come in, stay for a while, and go. While one is inside, it uses a goroutine, some memory, perhaps a database connection. Those things run out. So the question "how much do I need?" is really "how many are inside at the same time?". You do not need to guess it, because each person inside can be counted in two ways, and both ways must give the same sum.
:::

## Count the minutes twice | L = rate x stay | how many come, times how long they stay

Let every guest drop one coin into a box for each minute inside. After an hour, open the box.

- Counted by **guest**: 120 guests came, each stayed 5 minutes on average. That is 600 coins.
- Counted by the **clock**: in each of the 60 minutes, everybody inside paid one coin. 600 coins in 60 minutes means 10 people inside, on average.

So the average number inside is the arrival rate times the average stay. John Little proved it in 1961, and it needs no rule about who comes when. The times may be as uneven as they like:

```go run type hl=11
r := rand.New(rand.NewPCG(1, 2))
const minutes = 10_000
come, stay := 0, 0.0
inside := make([]int, minutes+200)
for m := range minutes {
	for range r.IntN(5) { // 0 to 4 guests, 2 on average
		long := 1 + r.IntN(9) // 1 to 9 minutes, 5 on average
		come++
		stay += float64(long)
		for k := range long {
			inside[m+k]++
		}
	}
}
sum := 0
for _, n := range inside {
	sum += n
}
rate := float64(come) / minutes
fmt.Printf("rate %.3f x stay %.3f = %.2f\n", rate, stay/float64(come),
	rate*stay/float64(come))
fmt.Printf("counted inside:       %.2f\n", float64(sum)/minutes)
```

::: sim littles How many are inside?
Move the arrival rate and the stay. Then let the stay get ten times longer, as if a database became slow.
:::

## Size the pool | connections | requests per second x seconds held

The law works for any room you draw a line around. Draw it around the database pool: 400 queries arrive in a second, and each holds a connection for 20 ms.

```go run
perSecond, seconds := 400.0, 0.020
busy := perSecond * seconds
fmt.Println("connections in use, on average:", busy)

// and the other way round: the most that 10 connections can do
fmt.Println("limit of a pool of 10:", 10/seconds, "queries a second")
```

You set the number of chairs with `db.SetMaxOpenConns(12)`. The default is no limit, and then a busy moment can open more connections than the database accepts. More chairs do not make a query faster. They only let more people in at once.

## Nearly full means very slow | leave room | 90% busy waits far more than 50%

A worker that needs 10 ms for each task can do 100 in a second. So can it take 99 in a second? On average, yes. But people do not arrive evenly, and a worker cannot save the free time of a quiet moment for a busy one.

```go run hl=9
r := rand.New(rand.NewPCG(1, 2))
const work = 10.0 // milliseconds for one task, on average
for _, busy := range []float64{0.5, 0.8, 0.9, 0.95, 0.99} {
	wait, total := 0.0, 0.0
	const n = 4_000_000
	for range n {
		gap := r.ExpFloat64() * work / busy
		task := r.ExpFloat64() * work
		wait = max(0, wait-gap)
		total += wait
		wait += task
	}
	fmt.Printf("%2.0f%% busy: waits %4.0f ms for %.0f ms of work\n",
		busy*100, total/n, work)
}
```

From 50 to 80 percent the wait grows by about 30 ms. From 95 to 99 percent it grows by hundreds. These numbers are for one worker and arrivals at random moments; other patterns give other numbers, but the curve bends the same way. Plan for a machine that is **not** full.

::: trap More comes in than goes out
If 110 tasks arrive in a second and 100 are finished, there is no average. The queue grows for as long as this lasts.

```go run
in, out, queue := 110, 100, 0
for s := 1; s <= 60; s++ {
	queue += in - out
	if s%20 == 0 {
		fmt.Printf("after %d s: %d waiting, the last one waits %.0f s\n",
			s, queue, float64(queue)/float64(out))
	}
}
```

A longer queue does not repair this. It only lets people wait longer for the same answer. Do less work, add workers, or [say no early](@rate-limits).
:::

::: predict The database gets slow
Your server gets 200 requests in a second. Each one waits 5 ms for the database. One morning the database needs 500 ms. The number of visitors is the same. How many requests are waiting inside your server now?
---
It was 200 x 0.005 = 1. Now it is 200 x 0.5 = 100. Nothing changed on your side, and yet you hold a hundred times more goroutines, connections and memory. This is how a slow neighbour brings down a healthy server, and why every wait needs [an end](@timeouts).
:::

::: exercise How many connections?
Write `poolSize(perSecond, held, use float64) int`. It returns how many connections you need so that they are busy only for the part `use` of the time, rounded up. Try it for 400 queries in a second, 20 ms each, 70 percent busy.
---
```go run
func poolSize(perSecond, held, use float64) int {
	return int(math.Ceil(perSecond * held / use))
}

fmt.Println(poolSize(400, 0.020, 0.7))
fmt.Println(poolSize(400, 0.040, 0.7))
```

Twice the time held needs about twice the connections. Often the better repair is to hold each one for less time.
:::

::: quiz A server gets 50 requests a second and each stays 200 ms. How many are inside on average?
- [ ] 250
- [ ] 4
- [x] 10
---
50 in a second times 0.2 seconds is 10. Put both numbers in the same unit first; that is where most mistakes happen.
:::
