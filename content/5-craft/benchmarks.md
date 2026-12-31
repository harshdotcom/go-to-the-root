---
title: "Benchmarks: time it, do not guess"
key: Benchmark
lead: Which of two ways is faster? Your feeling is a poor judge. A benchmark runs the code many times and tells you the cost of one run, in time and in memory.
hook: "One fall of a drop is too short to time. Fill a bucket, count the drops, and divide."
roots: bytes, distance
links: "stack-heap: where the allocations come from; append: why room made in advance saves copies; profiling: finds the spot that is worth a benchmark; latency: the same question for a whole service"
terms: "benchmark = a function that measures the cost of one run of some code; ns/op = nanoseconds for one run; allocation = one request for memory on the heap; noise = differences between runs that do not come from your code"
docs: "More predictable benchmarking with testing.B.Loop | https://go.dev/blog/testing-b-loop; benchstat | https://pkg.go.dev/golang.org/x/perf/cmd/benchstat"
---
```scene alt="Water drops fall from a tap into a bucket. Tara holds a stopwatch and counts: a thousand drops, divided by a thousand."
ground(204); path('M150 60H196V74H210V92H194V84H150Z',{fill:'s'}); line(172,60,172,48); line(160,48,184,48); for(const y of [108,126,144]) path(`M202 ${y}q-6 9 0 12q6 -3 0 -12Z`,{fill:'b'}); path('M174 160L182 204H224L232 160Z',{fill:'w'}); path('M177 176L182 204H224L229 176Z',{fill:'b'}); text(268,140,'1000\ndrops',{size:15}); const p=person(62,202,{who:'tara',look:'r',mood:'think',pose:'hold',say:'10 s / 1000'}); clock(p.hr[0]+12,p.hr[1]-8,15)
```

::: why
A processor does several billion small steps in a second. Adding two numbers takes so little time that a clock cannot catch it, and looking at the clock costs more than the work. So we do what you would do with a drop of water: repeat, take the time of all, and divide. And because the machine does other things in between, we do the whole thing more than once.
:::

## Let b.Loop count | b.Loop | repeats until enough time has passed

A benchmark lives in a `_test.go` file, begins with `Benchmark` and takes a `*testing.B`. Two ways to glue 200 words together:

```go test file=join_test.go args="-bench=. -benchtime=200ms" vary type hl=26,33
package join

import (
	"strings"
	"testing"
)

func plus(words []string) string {
	s := ""
	for _, w := range words {
		s += w
	}
	return s
}

func builder(words []string) string {
	var b strings.Builder
	for _, w := range words {
		b.WriteString(w)
	}
	return b.String()
}

func BenchmarkPlus(b *testing.B) {
	words := strings.Fields(strings.Repeat("hello ", 200))
	for b.Loop() {
		plus(words)
	}
}

func BenchmarkBuilder(b *testing.B) {
	words := strings.Fields(strings.Repeat("hello ", 200))
	for b.Loop() {
		builder(words)
	}
}
```

`b.Loop()` returns true until enough time has passed, one second if you do not say otherwise. What stands before the loop is not timed. The number in the middle says how often the loop ran, and **ns/op** is the time for one round, in billionths of a second.

`go test` alone does not run benchmarks. `-bench=.` runs all of them.

## Memory often explains it | -benchmem | bytes and allocations per run

```sh run with=join_test.go vary
$ go test -bench=. -benchtime=200ms -benchmem
```

Two more columns: bytes from the heap for each run, and the number of **allocations**. `s += w` makes a new string every time and copies everything so far, about 200 times. The builder keeps spare room, like [append](@append), and asked for new memory nine times. Time jumps around from run to run. Allocation counts hardly move, so they are the clue to look at first.

## One run is a rumour | noise | same code, other number: run it 10 times

```sh run with=join_test.go vary
$ go test -bench=Builder -benchtime=100ms -count=6
```

The same code, six different numbers. Other programs, a warm processor and the garbage collector all leave their mark. This is **noise**. If version B is 3 percent faster than A, and two runs of A differ by 5 percent, you have learned nothing yet.

So run each version at least 10 times on a quiet machine and compare the two groups, not two numbers. The Go team's tool `benchstat` does that and says whether the difference is larger than the noise:

```sh plain
$ go test -bench=. -count=10 > old.txt
  (change the code)
$ go test -bench=. -count=10 > new.txt
$ benchstat old.txt new.txt
```

::: trap The second round gets easier
Both benchmarks below sort 10,000 mixed numbers. One of them lies.

```go test args="-bench=. -benchtime=200ms" vary hl=11,18
func mixed() []int {
	s := make([]int, 10_000)
	for i := range s {
		s[i] = i * 7919 % 10_007
	}
	return s
}

func BenchmarkSortTwice(b *testing.B) {
	s := mixed()
	for b.Loop() {
		slices.Sort(s) // sorted already, from the second round on
	}
}

func BenchmarkSortFresh(b *testing.B) {
	s := mixed()
	for b.Loop() {
		slices.Sort(slices.Clone(s))
	}
}
```

`Sort` works in place, so the first one sorts a mixed slice once and a sorted slice ever after. Give each round the same work. (The copy is timed now too, but it is small beside the sorting.)
:::

::: predict What does room made in advance save?
`grow` starts with a nil slice and appends 1000 numbers. `ready` starts with `make([]int, 0, 1000)`. How many allocations does each need?

```go test args="-bench=. -benchtime=100ms -benchmem" vary
func fill(s []int) []int {
	for i := range 1000 {
		s = append(s, i)
	}
	return s
}

func BenchmarkGrow(b *testing.B) {
	for b.Loop() {
		fill(nil)
	}
}

func BenchmarkReady(b *testing.B) {
	for b.Loop() {
		fill(make([]int, 0, 1000))
	}
}
```
---
`ready` needs none at all here: the compiler sees that the slice never leaves the function and puts it on [the stack](@stack-heap). On the heap it would be one. `grow` starts small and moves to a larger array again and again, a dozen times on the way to 1000. Compare the bytes as well: every array that was left behind is counted.
:::

::: exercise Is the map worth it?
Looking for a name in a slice of 10 names, or in a map with 10 names: which is faster? Write both benchmarks. Then try 1000 names.
---
```go test args="-bench=. -benchtime=100ms" vary
func names(n int) ([]string, map[string]bool) {
	s, m := []string{}, map[string]bool{}
	for i := range n {
		name := fmt.Sprintf("name-%04d", i)
		s, m[name] = append(s, name), true
	}
	return s, m
}

func BenchmarkFind(b *testing.B) {
	for _, n := range []int{10, 1000} {
		s, m := names(n)
		last := s[n-1]
		b.Run(fmt.Sprint("slice-", n), func(b *testing.B) {
			for b.Loop() {
				slices.Contains(s, last)
			}
		})
		b.Run(fmt.Sprint("map-", n), func(b *testing.B) {
			for b.Loop() {
				_ = m[last]
			}
		})
	}
}
```

`b.Run` makes named benchmarks, like `t.Run`. The map costs about the same at both sizes. The slice costs what its length says, so its answer at 1000 names is very different from the one at 10.
:::

::: quiz Version A took 812 ns/op, version B took 798 ns/op, one run each. What now?
- [ ] Take B, it is faster
- [ ] Take A, it is simpler to read
- [x] Run both at least 10 times, then compare
---
Less than 2 percent apart can be pure noise. Measure both again and again, and if they turn out equal, choose the one that is nicer to read.
:::
