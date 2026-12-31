---
title: "Why many things at once?"
key: Concurrency
lead: Most programs spend most of their time waiting. While one thing waits, another can go on. That is the whole reason for this branch, and it works even with a single processor core.
hook: "One cook, three pots. The cook does not stand in front of the first one until it is done."
roots: distance, many
links: "goroutines: the tool Go gives you for it; latency: how long the waits of a backend really are; scheduler: who decides what runs now; what-is-a-backend: a server is asked by many people at the same moment"
terms: "concurrency = several tasks are in progress during the same time; parallelism = several tasks are being worked on at the same moment, on several cores; core = the part of a processor that carries out one stream of instructions"
docs: "Concurrency is not parallelism | https://go.dev/blog/waza-talk"
---
```scene alt="Mo, the cook, stirs one of three steaming pots on a stove. The other two cook by themselves."
ground(204); person(60,202,{who:'mo',look:'r',mood:'happy',hr:[104,116]}); box(98,142,212,60,'',{fill:'s'}); for (const x of [130,204,278]) {ring(x,172,8,8,{fill:'w'})} const pot=(x,f)=>{path(`M${x-26} 112H${x+26}V136Q${x+26} 141 ${x+20} 141H${x-20}Q${x-26} 141 ${x-26} 136Z`,{fill:f}); path(`M${x-32} 120H${x-26}M${x+26} 120H${x+32}`); for (const d of [-9,9]) path(`M${x+d} 92C${x+d-7} 84 ${x+d+7} 78 ${x+d} 68`,{c:'dim'})}; pot(138,'y'); pot(208,'b'); pot(278,'r'); path('M104 116L132 108',{sw:4})
```

::: why
A processor does a simple step in less than a billionth of a second. An answer from a machine in another city takes thousandths of a second, because [distance takes time](@seven-roots). In between, the processor could do millions of steps, and a program that does one thing after another does none: it stands and waits. So the question is not how to work faster. It is what else can be done during the wait.
:::

## Waiting is not working | waiting or working | a wait takes time, but no processor

Here three people are asked, one after the other. Each needs a tenth of a second to answer. `time.Sleep` plays the wait.

```go run vary type
func ask(name string) {
	time.Sleep(100 * time.Millisecond)
}

start := time.Now()
for _, name := range []string{"Asha", "Ravi", "Zoya"} {
	ask(name)
}
fmt.Println(time.Since(start).Round(10 * time.Millisecond))
```

The waits add up. Now all three are asked first, and then we wait for all of them together. The next two lessons explain `wg.Go` (start this next to the others) and `wg.Wait` (wait until all are done). For now, look at the time:

```go run vary hl=8,10
func ask(name string) {
	time.Sleep(100 * time.Millisecond)
}

start := time.Now()
var wg sync.WaitGroup
for _, name := range []string{"Asha", "Ravi", "Zoya"} {
	wg.Go(func() { ask(name) })
}
wg.Wait()
fmt.Println(time.Since(start).Round(10 * time.Millisecond))
```

Nothing became faster. The waits lie on top of each other, so together they take as long as the longest one.

## Concurrency is a way to build | structure | several tasks in progress

**Concurrency** means that the program is built from tasks that can each make progress on their own. The cook has three dishes in progress and two hands. **Parallelism** means that things are done at the very same moment. For that you need a second cook.

```scene w=640 h=214 alt="Two time lines. Above, one core works on tasks A, B and C in turns, never two at once. Below, two cores work at the same moment, one on A and C, the other on B." cap="Above: concurrent. Below: concurrent and parallel."
text(20,30,'one core',{size:14,anchor:'start'}); const c={A:'y',B:'b',C:'g'}; let x=20; for (const [t,w] of [['A',70],['B',90],['A',60],['C',80],['B',70],['C',60],['A',50]]) {box(x,42,w,32,t,{fill:c[t],r:2}); x+=w} text(20,112,'two cores',{size:14,anchor:'start'}); box(20,124,180,32,'A',{fill:'y',r:2}); box(200,124,140,32,'C',{fill:'g',r:2}); box(20,160,160,32,'B',{fill:'b',r:2}); arrow([380,176],[610,176],{c:'soft'}); text(495,200,'time',{size:14,c:'soft'}); text(440,146,'done sooner',{size:15})
```

You write the structure. Whether the parts then also run in parallel depends on the machine, and the program is right either way.

## Parallelism needs cores | same moment | only for real work, and only with cores

We do four jobs at once, first on one core, then on four. One kind of job waits, the other one calculates.

```go run vary
func wait() { time.Sleep(100 * time.Millisecond) }

func calculate() {
	n := 1
	for i := range 300_000_000 {
		n += i % 7
	}
	runtime.KeepAlive(n)
}

func four(job func()) time.Duration {
	start := time.Now()
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(job)
	}
	wg.Wait()
	return time.Since(start).Round(10 * time.Millisecond)
}

for _, cores := range []int{1, 4} {
	runtime.GOMAXPROCS(cores) // use at most this many cores
	fmt.Println(cores, "waiting:", four(wait), "calculating:", four(calculate))
}
```

Four waits fit into one core without any trouble. Four calculations do not: on one core they stand in line, and only more cores make them faster. A backend is often of the first kind: it waits for the database, for other services and for slow phones.

## One part stays in line | the part in line | it limits the whole, whatever you add

Some work cannot be split: open the box before you unpack it. If a tenth of a job must be done in one line, more cores help less and less.

```go run
for _, cores := range []float64{1, 2, 4, 16, 1000} {
	speed := 1 / (0.1 + 0.9/cores)
	fmt.Printf("%4.0f cores: %4.1f times as fast\n", cores, speed)
}
```

This is known as Amdahl's law. Even with endlessly many cores, this job is never more than 10 times as fast. So look for the part in line first.

::: trap More tasks, more speed?
Doing things at once has a price. The order is no longer fixed, and tasks that touch the same data can damage it, as you will see in [data races](@data-races). A small calculation is often *slower* when it is split up, because starting and joining the parts costs more than the work. Begin with the plain version. Split it when there is a wait to use, or when you have measured a gain.
:::

::: predict Three requests and one core
A server has one core. For each request it calculates for 1 ms and waits 99 ms for the database. Three requests arrive together. When are all three answered: after about 100 ms or after about 300 ms?
---
After a little more than 100 ms. The calculations stand in line, 3 ms in all, but the three waits run at the same time. If each request calculated for 99 ms and waited for 1 ms, it would be close to 300.
:::

::: exercise What is it waiting for?
A program downloads 50 pictures, one after another, and makes each of them smaller. A download takes 200 ms, making it smaller takes 20 ms of calculation. How long does it take now? What is the best you can hope for with one core, if all downloads can run at once?
---
```go run
download, shrink := 200*time.Millisecond, 20*time.Millisecond
fmt.Println("in line:   ", 50*(download+shrink))
fmt.Println("all at once:", download+50*shrink)
```

On one core the calculations still stand in line. More cores would shorten the second part. The other side may also not like 50 downloads at the same moment, so in practice you set a [limit](@worker-pools).
:::

::: quiz Your program has one core and asks ten slow servers. Can concurrency make it faster?
- [ ] No, because one core does one thing at a time
- [x] Yes, because the waits can overlap
- [ ] Only if the servers have several cores
---
While it waits, the core is free. All ten questions can be on their way at once, and the program is done soon after the slowest answer.
:::
