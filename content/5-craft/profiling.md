---
title: "Profiling: find the slow spot before you touch it"
key: Profile
lead: Most of the time of a program is spent in a few lines, and they are seldom the ones you suspect. A profiler looks inside while it runs and counts where it is.
hook: "Do not repair every pipe in the house. Look for the wet spot first."
roots: bytes, change
links: "benchmarks: they run the code while the profiler looks, and prove the repair afterwards; stack-heap: heap profiles show who asks for memory; goroutine-leaks: another profile shows stuck goroutines; latency: a service can be slow while its processor sleeps"
terms: "profile = counts of where a program spends its time or memory; CPU profile = many samples of which function was running; heap profile = samples of which lines asked for memory; hot spot = a place where a large part of the time goes; flat = time in the function itself; cum = time in the function and everything it calls"
docs: "Profiling Go Programs | https://go.dev/blog/pprof; Package runtime/pprof | https://pkg.go.dev/runtime/pprof; Diagnostics | https://go.dev/doc/diagnostics"
---
```scene alt="A long pipe runs along a wall and drips at one place only. Meera stands beside it with a magnifying glass. Ravi stands at the wrong end of the pipe with a large wrench."
ground(204); path('M8 92H312V108H8Z',{fill:'s'}); for(const x of [70,150,230]) line(x,88,x,112,{sw:4}); path('M196 112q-7 11 0 14q7 -3 0 -14ZM196 136q-7 11 0 14q7 -3 0 -14Z',{fill:'b'}); path('M172 204Q196 190 222 204Z',{fill:'b'}); person(272,202,{who:'meera',look:'l',mood:'happy',pose:'hold',hr:[228,146],say:'Here!',sx:272,sy:40}); glass(214,134,14); person(54,202,{who:'ravi',look:'l',mood:'think',pose:'up',hr:[28,122]}); path('M28 122L22 112M18 114L16 104M22 112L28 104',{sw:4}); text(108,150,'fine here',{size:14,c:'soft'})
```

::: why
A program of ten thousand lines runs some lines once and others ten million times. If you make a line twice as fast that uses one percent of the time, the whole gains half a percent, and the code is harder to read for ever. If you find the line that uses eighty percent, you gain a lot with one change. So before you change anything, you have to know **where** the time goes. Reading the code does not tell you, because it does not show how often each line runs.
:::

## Look a hundred times a second | samples | often seen there means time spent there

A **CPU profile** works by sampling. About 100 times per second the program is stopped for a moment, and the profiler writes down which function is running and who called it. A function that shows up in half of all samples uses about half of the time.

Let us find a real one. This code counts the words of a text and returns the most frequent ones.

```go test file=words.go quiet
package words

import (
	"regexp"
	"strings"
)

func clean(word string) string {
	letters := regexp.MustCompile(`[^a-z]+`)
	return letters.ReplaceAllString(strings.ToLower(word), "")
}

// Count says how often each word stands in the text.
func Count(text string) map[string]int {
	n := map[string]int{}
	for _, w := range strings.Fields(text) {
		n[clean(w)]++
	}
	return n
}
```

```go test file=words_test.go with=words.go quiet
package words

import (
	"strings"
	"testing"
)

var text = strings.Repeat("To be, or not to be: that is the Question. ", 100)

func TestCount(t *testing.T) {
	n := Count(text)
	if n["be"] != 200 || n["question"] != 100 {
		t.Errorf("be %d, question %d", n["be"], n["question"])
	}
}

func BenchmarkCount(b *testing.B) {
	for b.Loop() {
		Count(text)
	}
}
```

Before you read on: which line would you change?

## Ask for the top list | go tool pprof -top | flat: itself, cum: with all it calls

A benchmark is a good way to keep the code busy while the profiler looks.

```sh run with=words.go,words_test.go vary
$ go test -bench=. -cpuprofile=cpu.out | grep ns/op
$ go tool pprof -top -cum cpu.out 2>/dev/null >top.txt
$ grep -E 'flat|course\.|MustCompile|ReplaceAllString$' top.txt
```

**flat** is the time in the function itself, **cum** the time in it together with everything it calls. `clean` has almost nothing of its own, yet nearly all the time of `Count` passes below it. What is missing from 100 percent belongs mostly to the [garbage collector](@garbage-collector), which sweeps up behind `clean`. Now look inside `clean`, line by line (again flat, then cum):

```sh run with=words.go,words_test.go vary
$ go test -bench=. -cpuprofile=cpu.out >/dev/null
$ go tool pprof -list=course.clean cpu.out 2>/dev/null | grep letters
```

Now it is plain. The line with `regexp.MustCompile` takes the largest part: the pattern is translated again for every single word, although it never changes.

## Repair one thing, measure again | one change | same benchmark, before and after

Translate the pattern once, when the program starts:

```go test file=fixed.go quiet type hl=8
package words

import (
	"regexp"
	"strings"
)

var letters = regexp.MustCompile(`[^a-z]+`)

func clean(word string) string {
	return letters.ReplaceAllString(strings.ToLower(word), "")
}

func Count(text string) map[string]int {
	n := map[string]int{}
	for _, w := range strings.Fields(text) {
		n[clean(w)]++
	}
	return n
}
```

```sh run with=fixed.go,words_test.go vary
$ go test -bench=. | grep -E 'ns/op|ok'
```

Several times faster, with one line moved. The test ran too, so the answer is still right. Now stop, unless the program is still too slow. If it is, take a **new** profile: the old one describes a program that no longer exists.

## Memory has a profile too | heap profile | who asked for it, and how much is still held

```sh run with=words.go,words_test.go vary
$ go test -bench=. -memprofile=mem.out >/dev/null
$ go tool pprof -sample_index=alloc_space -top -cum mem.out \
    2>/dev/null | grep 'course\.'
```

`alloc_space` counts all memory that was ever asked for, which explains a busy garbage collector. Here nearly all of it is asked for below `clean`. `inuse_space` counts what is still held, which helps when a program grows and grows. `go tool pprof -http=:8000 cpu.out` shows the same numbers as pictures in the browser.

A running server can be asked for profiles through `net/http/pprof`. It answers anyone who can reach it, so never put it on an address that strangers can open.

::: trap Speed that nobody asked for
Someone replaces clear code by clever code because it "must be faster", without a measurement. Often the gain is nothing, and the next reader pays for it every day. First ask whether it is too slow **for somebody**. Then profile. Then change one thing.
:::

::: predict How much can you gain?
A request takes 200 ms. The profile says that `encode` uses 10 percent of it. You make `encode` ten times faster. How long does a request take now?
---
182 ms. `encode` took 20 ms and now takes 2. Even if it took no time at all, the request would still need 180 ms. The part that you do not touch is the limit, so begin with the largest part.
:::

::: exercise Find the second hot spot
Take the repaired version. Use `strings.Map` or a loop in place of the regular expression, so that a word is cleaned in one pass. Does the test still pass, and is it worth it?
---
```go test args="-bench=." with=words_test.go vary
package words

import (
	"strings"
	"testing"
)

func clean(word string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case 'a' <= r && r <= 'z':
			return r
		case 'A' <= r && r <= 'Z':
			return r + 'a' - 'A'
		}
		return -1 // leave it out
	}, word)
}

func Count(text string) map[string]int {
	n := map[string]int{}
	for _, w := range strings.Fields(text) {
		n[clean(w)]++
	}
	return n
}

func TestClean(t *testing.T) {
	if got := clean("Question."); got != "question" {
		t.Errorf("clean = %q", got)
	}
}
```

It is faster again. Whether that is worth it depends on how many texts you have. For ten a day, the version with the pattern is fine.
:::

::: quiz A function has 1 percent flat and 90 percent cum. What does that say?
- [ ] It is broken
- [x] The time goes into functions that it calls
- [ ] Rewriting its own lines will help most
---
Its own statements cost almost nothing, but nearly all the time passes while it is waiting for something it called. Follow the calls downwards, or call them less often.
:::
