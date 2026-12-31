---
title: "Latency: how far away is the answer?"
key: Latency
lead: Every answer has to travel. Memory is on your desk, a disk is down the street, and another continent is a journey that no money can make short. Measure the distance before you try to be fast.
hook: "Sugar from the table takes a second. Sugar from across the sea takes a ship, however fast you run to the harbour."
roots: distance
links: "profiling: finds the time spent inside your program, while this lesson counts the time spent outside; n-plus-one: many small trips to the database are latency, multiplied; caching: move the answer nearer; timeouts: how long may a trip take?"
terms: "latency = the time from asking until the answer is there; round trip = the way there and back; percentile = p99 is the time that 99 of 100 requests do not exceed; tail latency = the slow end, the few requests that take much longer than the others"
docs: "Primer on Latency and Bandwidth | https://hpbn.co/primer-on-latency-and-bandwidth/; The Tail at Scale, Dean and Barroso | https://cacm.acm.org/research/the-tail-at-scale/"
---
```scene alt="Asha takes sugar from a table. Behind it is a shop down the road, and far away, across the sea, another land. The arrows to them get longer."
ground(204,10,212); const p=person(44,202,{who:'asha',look:'r',mood:'happy',hr:[84,152]}); table(66,202,44,{h:38}); box(80,143,18,21,'',{fill:'y'}); text(88,222,'1 second',{size:13}); box(168,152,40,50,'',{fill:'w'}); path('M162 152H214L206 138H170Z',{fill:'b'}); door(188,202,{w:16,h:30}); text(188,222,'half an hour',{size:13}); path('M216 204Q226 198 236 204T256 204T276 204',{c:'b'}); path('M276 204Q292 178 312 204Z',{fill:'g'}); line(296,190,296,170); path('M296 170L310 175L296 180Z',{fill:'r'}); text(284,222,'weeks',{size:13}); arrow([92,136],[184,130],{bend:-.25,c:'soft'}); arrow([60,66],[296,162],{bend:-.38,c:'soft'}); text(250,44,'the same sugar',{size:14,c:'soft'})
```

::: why
A signal is a physical thing. It moves through copper, glass or air, and nothing moves faster than light in empty space. In glass fibre light is slower still, about 200,000 kilometres in a second. So a distance has a **smallest possible time**, and no faster computer can go below it. You can only do three things about it: come closer, make fewer trips, or do something useful while you wait.
:::

## Glass has a speed limit | the speed of light | in glass, 200 km each millisecond

Work out the floor before you measure anything. The distances below are straight lines over the globe; a real cable is longer.

```go run type
const fibre = 200.0 // kilometres in one millisecond

type trip struct {
	to string
	km float64
}

trips := []trip{
	{"next building", 1},
	{"New York to London", 5585},
	{"New York to Sydney", 15993},
}
for _, t := range trips {
	there := t.km / fibre
	fmt.Printf("%-20s %7.2f ms there and back\n", t.to, 2*there)
}
```

If a page in Sydney asks a server in New York three times, one after the other, you have spent almost half a second on physics alone.

## Measure what is near | near and far | memory, disk, network: measure

These numbers come from the machine that checked this lesson. Yours will differ. Look at the size, not at the digits.

```go run vary
func each(n int, work func()) time.Duration {
	start := time.Now()
	for range n {
		work()
	}
	return time.Since(start) / time.Duration(n)
}

// memory: follow a random chain, so that the next place is a surprise
order := rand.New(rand.NewPCG(1, 2)).Perm(4_000_000)
next, at := make([]int, len(order)), 0
for i, v := range order {
	next[v] = order[(i+1)%len(order)]
}
fmt.Println("read from memory  ", each(1_000_000, func() { at = next[at] }))

// disk: write 4096 bytes and wait until they are safe
f, _ := os.CreateTemp("", "latency")
defer os.Remove(f.Name())
page := make([]byte, 4096)
fmt.Println("write and sync    ", each(50, func() {
	f.Write(page)
	f.Sync()
}))

// network: a request to a server on this same machine
srv := httptest.NewServer(http.NotFoundHandler())
defer srv.Close()
fmt.Println("HTTP on this host ", each(500, func() {
	res, _ := http.Get(srv.URL)
	io.Copy(io.Discard, res.Body)
	res.Body.Close()
}))
```

One nanosecond is a thousandth of a microsecond, and a microsecond (`µs`) is a thousandth of a millisecond. The last line never left the machine. Between two buildings, and then between two continents, the distance is added on top.

::: sim latency Stretch the times
Nobody can feel a nanosecond. Here one read from memory lasts a whole second, and everything else grows with it.
:::

## The average hides people | percentiles | p99: 99 of 100 are not slower

Sort the times and walk along the row. The value in the middle is the median, **p50**. The value that 99 of 100 do not exceed is **p99**.

```go run hl=4
func percentile(sorted []time.Duration, p float64) time.Duration {
	// nearest rank: the smallest value that covers p percent of the row
	rank := int(math.Ceil(p / 100 * float64(len(sorted))))
	return sorted[rank-1]
}

var times []time.Duration
for i := range 1000 {
	t := 10 * time.Millisecond
	if i%50 == 0 { // 2 of every 100 are slow
		t = time.Second
	}
	times = append(times, t)
}
slices.Sort(times)
var sum time.Duration
for _, t := range times {
	sum += t
}
fmt.Println("average", sum/time.Duration(len(times)))
fmt.Println("p50    ", percentile(times, 50))
fmt.Println("p99    ", percentile(times, 99))
```

The average says about 30 ms. **Nobody** waited 30 ms. Most waited 10, and two in a hundred waited a full second. So say "p50 is 10 ms and p99 is one second", and both groups can be seen.

## Many parts, one slow whole | the tail grows | ask 100 parts, wait for the slowest

Say that one server is slow only once in a hundred times. Now a page asks many servers at once and needs all the answers.

```go run
for _, n := range []int{1, 10, 100} {
	allFast := math.Pow(0.99, float64(n))
	fmt.Printf("ask %3d servers: %2.0f%% of pages are slow\n",
		n, 100*(1-allFast))
}
```

What was rare for one part is normal for the whole. Jeff Dean and Luiz Barroso of Google described this in "The Tail at Scale", with this same example of 100 servers and 63 percent.

```scene w=640 h=200 alt="Mo sends one question to five servers at the same time. Four answer after 10 milliseconds, one after one second. The page is ready after one second." cap="The page is ready when the last answer is in."
person(50,190,{who:'mo',look:'r',pose:'point'}); ['10 ms','10 ms','1 second','10 ms','10 ms'].forEach((t,i)=>{const y=14+i*36, slow=i===2; line(100,100,170,y+12,{c:'dim'}); box(170,y,slow?330:26,24,'',{fill:slow?'r':'g'}); text(slow?510:206,y+18,t,{anchor:'start',size:14})}); line(500,8,500,192,{c:'soft',dash:true}); text(510,186,'ready',{size:15,anchor:'start'})
```

::: trap The average of two p99 values
Two servers report their own p99, and a dashboard shows the average. That number belongs to nobody.

```go run
func p99(row []int) int {
	s := slices.Sorted(slices.Values(row))
	return s[int(math.Ceil(0.99*float64(len(s))))-1]
}

busy := slices.Repeat([]int{10}, 9900)    // 9900 requests, 10 ms
idle := slices.Repeat([]int{10, 900}, 50) // 100 requests, half slow
fmt.Println("average of both:", (p99(busy)+p99(idle))/2)
fmt.Println("p99 of all:     ", p99(slices.Concat(busy, idle)))
```

Percentiles cannot be added or averaged. Keep the counts, put them together, and take the percentile last. [Metrics](@metrics-traces) shows how.
:::

::: predict How long until the first byte?
A person in Sydney opens your page, and your server is in New York. A new connection costs one round trip for TCP and one for TLS 1.3. Then the request goes out and the answer comes back. How fast can that be, at best?
---
Three round trips of 160 ms, so 480 ms, and your handler has not even used one millisecond. Making the handler faster will not be noticed. A server nearer to Sydney, or a connection that stays open, will be.
:::

::: exercise Ask a second server
One answer in 100 takes 1000 ms, the others take 10 ms. Try this trick: if there is no answer after 20 ms, ask a second server too, and take whichever answer comes first. Simulate 100,000 requests. How many are still slow, and how many extra requests did you send?
---
```go run
r := rand.New(rand.NewPCG(1, 2))
ask := func() int {
	if r.IntN(100) == 0 {
		return 1000
	}
	return 10
}
slow, extra := 0, 0
for range 100_000 {
	t := ask()
	if t > 20 {
		extra++
		t = min(t, 20+ask())
	}
	if t > 100 {
		slow++
	}
}
fmt.Println("still slow:", slow, "of 100000")
fmt.Println("extra requests:", extra)
```

About 1 in 10,000 stays slow, for about 1 percent more work. The paper calls this a **hedged request**. Use it only for requests that are [safe to repeat](@safe-methods), and only if slowness hits the servers independently.
:::

::: quiz A service reports an average of 40 ms, but some users complain. What do you look at first?
- [x] The higher percentiles, such as p99
- [ ] The average over a longer time
- [ ] The fastest request of the day
---
A longer average hides the same people even better. The complaints come from the tail, and only a high percentile shows it.
:::
