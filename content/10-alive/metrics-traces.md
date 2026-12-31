---
title: "Metrics and traces: see it from outside"
key: Observe
lead: You cannot stand next to a running server and look. So let it tell you three things, what happened, how often and how fast, and where the time went. Then let only what people feel wake you at night.
hook: "The diary says what happened, the pulse says how the heart is doing, and the thread shows the way through the house."
roots: distance, failure
links: "logging: the first of the three; latency: percentiles are why you count in buckets; profiling: goes deeper, into one process; circuit-breakers: opens on its own, but you want to know about it"
terms: "metric = a number measured over and over again; histogram = counts how many values fell into each range; trace = the way of one request through all services; span = one step of a trace, with a start and an end; SLO = service level objective, the goal you have set, such as 99.9 percent good answers; error budget = how much may go wrong until the goal is missed"
docs: "Exposition formats, Prometheus | https://prometheus.io/docs/instrumenting/exposition_formats/; Trace Context, W3C | https://www.w3.org/TR/trace-context/; Alerting on SLOs, Google SRE | https://sre.google/workbook/alerting-on-slos/"
---
```scene alt="Meera, a doctor, stands before a closed machine. On it are an open diary, a pulse line and a red thread that runs from box to box."
ground(204); person(40,202,{who:'meera',look:'r',mood:'think',pose:'think'}); box(92,30,216,174,'',{fill:'s',r:8}); paper(106,44,62,56,4); text(236,66,'logs: what',{size:15}); box(106,110,62,34,'',{fill:'w'}); path('M110 128H122L127 116L134 140L140 122L144 128H164',{c:'r',sw:2.2}); text(238,124,'metrics:\nhow many',{size:15}); for(const [x,y] of [[108,156],[132,170],[156,156]]) box(x,y,16,14,'',{fill:'y',r:2}); path('M98 163H108M124 163L132 176M148 176L156 163',{c:'r',sw:2.4}); text(240,176,'traces: where',{size:15})
```

::: why
Your program runs far away, in many copies, and answers thousands of people. When one of them writes "it was slow yesterday", the moment is gone. You cannot ask the program afterwards what it did not write down. So it must speak while it works, and it must be planned before the trouble comes. But writing down everything costs money and hides the one important line. So ask first which question you will have, and let each kind of question have its own kind of record.
:::

## Three questions | logs, metrics, traces | what happened, how many, where

| | answers | costs |
|---|---|---|
| **log** | what happened to this one request? | grows with every request |
| **metric** | how many, how fast, compared with yesterday? | stays the same, however many people come |
| **trace** | which of the seven services was slow for this request? | grows; often only some requests are kept |

A metric wakes you, a trace shows you the place, and the [log](@logging) tells you the reason.

## Rate, errors, duration | three numbers | how many, how many failed, how long

For anything that answers requests, begin with these three. The **rate** and the **errors** are counters that only go up. For the **duration**, remember that an [average hides the tail](@latency), and that percentiles cannot be added together. So count in **buckets**: how many requests took at most 10 ms, at most 100 ms, and so on. Buckets from ten servers can be added, if all use the same limits.

Here is one by hand, in the text form that Prometheus reads. Prometheus is a program that asks each server for its numbers every few seconds and remembers them.

```go run type hl=12-14
type Histogram struct {
	mu     sync.Mutex
	limits []float64 // in seconds
	counts []int     // how many took at most this long
	sum    float64
	all    int
}

func (h *Histogram) Observe(seconds float64) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i, limit := range h.limits {
		if seconds <= limit {
			h.counts[i]++ // a fast one counts in every larger bucket too
		}
	}
	h.sum += seconds
	h.all++
}

func (h *Histogram) WriteTo(w io.Writer, name string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	fmt.Fprintf(w, "# TYPE %s histogram\n", name)
	for i, limit := range h.limits {
		fmt.Fprintf(w, "%s_bucket{le=\"%g\"} %d\n", name, limit, h.counts[i])
	}
	fmt.Fprintf(w, "%s_bucket{le=\"+Inf\"} %d\n", name, h.all)
	fmt.Fprintf(w, "%s_sum %g\n%s_count %d\n", name, h.sum, name, h.all)
}

h := &Histogram{limits: []float64{0.01, 0.1, 1}, counts: make([]int, 3)}
for _, s := range []float64{0.004, 0.006, 0.05, 0.02, 2.5} {
	h.Observe(s)
}
h.WriteTo(os.Stdout, "http_request_duration_seconds")
```

`le` means "less or equal". Four of five requests took at most 0.1 seconds, and one took longer than a second. In a real program use the Prometheus client library and measure in one [middleware](@middleware), so that no handler is forgotten.

## One id through all services | traceparent | same trace id everywhere, a new span at each hop

A request goes through the shop, the price service and the stock service. Each writes its own log. To put them together, give the request an id at the door and pass it on with each call. The W3C has made a header for this:

```http
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
```

Version, **trace id** (the same on the whole way), **parent id** (which step sent this), and flags. Each service keeps the trace id and puts in an id of its own step.

```go run hl=6,18
func next(traceparent string) string {
	p := strings.Split(traceparent, "-")
	if len(p) != 4 || len(p[1]) != 32 {
		return "" // a real one starts a new trace here
	}
	return fmt.Sprintf("%s-%s-%016x-%s", p[0], p[1], rand.Uint64(), p[3])
}

prices := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		fmt.Println("prices got trace", r.Header.Get("traceparent")[3:35])
	}))
defer prices.Close()

shop := func(incoming string) {
	fmt.Println("shop got trace  ", incoming[3:35])
	out, _ := http.NewRequest("GET", prices.URL, nil)
	out.Header.Set("traceparent", next(incoming))
	res, err := http.DefaultClient.Do(out)
	if err == nil {
		res.Body.Close()
	}
}
shop("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
```

If each service also reports when its step began and ended, you can draw the whole request as a picture:

```scene w=640 h=180 alt="A trace as bars over time. The shop takes 900 milliseconds. Inside it, users takes 40, prices takes 700, and inside prices a database query takes 680." cap="One look: the query below the prices is the slow part."
[['shop',100,468,16,'w','900 ms'],['users',108,21,54,'w','40 ms'],['prices',140,364,92,'y','700 ms'],['query',147,354,130,'r','680 ms']].forEach(([t,x,bw,y,f,ms])=>{text(88,y+20,t,{anchor:'end',size:15}); box(x,y,bw,28,'',{fill:f}); text(x+bw+8,y+20,ms,{anchor:'start',size:13.5,c:'soft'})})
```

Write the trace id into every log line too. Then the picture leads you to the right lines. OpenTelemetry is the set of libraries that most tools understand for this.

## What may wake you | SLO | a goal, a budget, and an alert when it burns

Nothing is right all of the time, so say how much is good enough. This is the **SLO**: for example, 99.9 percent of the requests in 30 days get a good answer within half a second. The rest, 0.1 percent, is your **error budget**.

```go run
goal, perDay := 0.999, 2_000_000.0
budget := (1 - goal) * perDay * 30
fmt.Printf("may fail in 30 days: %.0f of %.0f\n", budget, perDay*30)
fmt.Printf("or be down for %.0f minutes\n", (1-goal)*30*24*60)

for _, bad := range []float64{0.001, 0.0144, 1} {
	hours := 30 * 24 * (1 - goal) / bad
	fmt.Printf("%6.2f%% errors: the budget is gone in %6.1f hours\n",
		bad*100, hours)
}
```

Wake a person when the budget **burns fast**. The second line in the loop is an alert that Google recommends: 14.4 times faster than planned, which eats 2 percent of the month in one hour. As long as there is budget left, you may take risks and release. When it is used up, make things safe first.

::: trap A label for each user
Metrics can have labels, like `status="500"`. Each different value makes one more series that must be remembered. Somebody adds the user id.

```go run
status, paths, buckets, users := 5, 20, 12, 100_000
fmt.Println("without the user:", status*paths*buckets, "series")
fmt.Println("with the user:   ", status*paths*buckets*users, "series")
```

The program that collects them falls over. The same happens with the raw path `/orders/1002`; use the pattern `/orders/{id}`. What belongs to one person goes into the log or the trace.
:::

::: predict The processor is at 95 percent
At three in the morning, an alert says that the processors of your servers are at 95 percent. The answers are as fast as always, and there are no errors. Should somebody get up?
---
No. Nobody is hurt, and a busy processor may be a night job that does its work. Look at it tomorrow. Wake people for what users feel: errors and slow answers. Too many alerts teach people to ignore the one that matters.
:::

::: exercise Read a percentile from the buckets
Write `atMost(limits []float64, counts []int, all int, p float64) float64`. It returns the smallest limit below which at least the part `p` of all requests lies, or infinity. Try it for p50 and p99 with 1000 requests, of which 700 took at most 0.01 s, 985 at most 0.1 s, and 998 at most 1 s.
---
```go run
func atMost(limits []float64, counts []int, all int, p float64) float64 {
	for i, c := range counts {
		if float64(c) >= p*float64(all) {
			return limits[i]
		}
	}
	return math.Inf(1)
}

limits, counts := []float64{0.01, 0.1, 1}, []int{700, 985, 998}
fmt.Println("p50 at most", atMost(limits, counts, 1000, 0.50))
fmt.Println("p99 at most", atMost(limits, counts, 1000, 0.99))
fmt.Println("p99.9      ", atMost(limits, counts, 1000, 0.999))
```

You learn the range, not the exact value. So put limits near the numbers that matter to you, such as the half second in your goal.
:::

::: quiz One request of one customer was slow yesterday at 10:14. Where do you look first?
- [ ] In the metrics, because they hold all numbers
- [ ] In the error budget
- [x] In the trace and the logs of that request, found by its trace id
---
Metrics have forgotten the single request; they know only sums. The trace shows which step took the time, and the log lines with the same id say why.
:::
