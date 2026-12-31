---
title: "Project: a tool that reads a big log"
key: Logtool
lead: You build a command that reads a log of any size as a stream and answers two questions. Which pages were asked for most, and how often did the server fail? Everything from this branch comes together.
hook: "One look at each card as it passes, one mark on the slate. The heap may be as high as a house, the slate stays small."
roots: bytes, change
links: "streams: one line in memory at a time; json: each line is an object; maps: the counters; testing: run is tested without a file; status-codes: 5xx means that the server failed; metrics-traces: the same numbers, counted while the server runs"
terms: "flag = a named setting on the command line, such as -n 3; standard input = the stream that another program or the keyboard can feed; error rate = failed requests divided by all requests"
docs: "Package flag | https://pkg.go.dev/flag; bufio.Scanner | https://pkg.go.dev/bufio#Scanner"
---
```scene alt="Cards pass on a belt out of a pile as high as the ceiling. Kabir looks at one card and makes marks on a small slate with three rows."
ground(204); for(let i=0;i<13;i++) box(10+(i%3)*3,190-i*13,52,13,'',{fill:i%4===1?'r':'w',r:2}); belt(74,176,152); line(88,189,88,204); line(212,189,212,204); box(84,154,30,20,'200',{fill:'w',mono:true,size:12}); box(132,154,30,20,'500',{fill:'r',mono:true,size:12}); box(180,154,30,20,'200',{fill:'w',mono:true,size:12}); person(262,202,{who:'kabir',look:'l',mood:'think',pose:'read',hr:[224,140]}); path('M176 4H300V68H176Z',{fill:'k'}); path('M182 10H294V62H182Z',{fill:'w'}); text(190,26,'/cart',{mono:true,size:13,anchor:'start'}); text(190,41,'/tea',{mono:true,size:13,anchor:'start'}); text(190,56,'fail',{mono:true,size:13,anchor:'start'}); path('M242 16V26M247 16V26M252 16V26M257 16V26M239 25L260 17M266 16V26M242 32V42M247 32V42'); path('M242 47V57',{c:'r'}); text(120,136,'one at a time',{size:14})
```

::: why
A server that answers ten requests a second writes almost a million lines a day. No person reads them, and a file like that may not even fit into memory. But the question is small: which pages, how often, how many failures? For the answer you need to see each line **once** and keep only the counts. That is a stream, a map and a sort.
:::

## Decide what it does | the job | a stream in, a short table out

The log has one JSON object per line, as `slog` [writes it](@logging):

```json
{"level":"INFO","msg":"finished","path":"/cart","status":200}
{"level":"ERROR","msg":"finished","path":"/tea","status":500}
```

The tool is called `logtop`. It reads a file or its standard input, `-n` says how many paths it shows, and a broken line is counted but does not stop it. A log that is still being written may end in the middle of a line.

First the counting. It knows nothing about files or flags:

```go test file=stats.go quiet hl=26,27,28 type
package main

import (
	"bufio"
	"cmp"
	"encoding/json"
	"io"
	"maps"
	"slices"
)

type stats struct {
	total, failed, broken int
	paths                 map[string]int
}

// count reads one JSON object per line until the stream ends.
func count(r io.Reader) (stats, error) {
	s := stats{paths: map[string]int{}}
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		var line struct {
			Path   string `json:"path"`
			Status int    `json:"status"`
		}
		err := json.Unmarshal(sc.Bytes(), &line)
		if err != nil || line.Path == "" {
			s.broken++
			continue
		}
		s.total++
		s.paths[line.Path]++
		if line.Status >= 500 {
			s.failed++
		}
	}
	return s, sc.Err()
}

// top returns the n paths with the highest counts.
func (s stats) top(n int) []string {
	byCount := func(a, b string) int {
		return cmp.Or(cmp.Compare(s.paths[b], s.paths[a]), cmp.Compare(a, b))
	}
	names := slices.SortedFunc(maps.Keys(s.paths), byCount)
	return names[:min(max(n, 0), len(names))]
}
```

`byCount` puts high counts first. When two are equal, the name decides. Without that second rule the order would change from run to run, because a [map](@maps) has none.

## Give run everything it needs | run | args, input, output come in; an error goes out

```go test file=main.go with=stats.go quiet
package main

import (
	"flag"
	"fmt"
	"io"
	"os"
)

func run(args []string, in io.Reader, out io.Writer) error {
	fs := flag.NewFlagSet("logtop", flag.ContinueOnError)
	n := fs.Int("n", 3, "how many paths to show")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if name := fs.Arg(0); name != "" {
		f, err := os.Open(name)
		if err != nil {
			return err
		}
		defer f.Close()
		in = f
	}
	s, err := count(in)
	if err != nil {
		return fmt.Errorf("reading the log: %w", err)
	}
	for _, p := range s.top(*n) {
		fmt.Fprintf(out, "%8d  %s\n", s.paths[p], p)
	}
	rate := 0.0
	if s.total > 0 {
		rate = 100 * float64(s.failed) / float64(s.total)
	}
	fmt.Fprintf(out, "%8d  requests, %.1f%% failed", s.total, rate)
	fmt.Fprintf(out, ", %d broken lines\n", s.broken)
	return nil
}

func main() {
	if err := run(os.Args[1:], os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "logtop:", err)
		os.Exit(1)
	}
}
```

A **flag** is a named setting such as `-n 5`. `fs.Int` makes one with a default and a line of help, and gives you a pointer to its value. `fs.Arg(0)` is the first argument that is not a flag. `main` has nothing left to do but pass in the real world.

## Test it without a file | the test | a string goes in, a string comes out

```go test file=main_test.go with=stats.go,main.go
package main

import (
	"strings"
	"testing"
)

const sample = `{"path":"/tea","status":200}
{"path":"/cart","status":500}
{"path":"/tea","status":404}
{"path":"/about","status":200}
{"path":"/ca`

func TestRun(t *testing.T) {
	var out strings.Builder
	err := run([]string{"-n", "2"}, strings.NewReader(sample), &out)
	if err != nil {
		t.Fatal(err)
	}
	want := `       2  /tea
       1  /about
       4  requests, 25.0% failed, 1 broken lines
`
	if out.String() != want {
		t.Errorf("got\n%s\nwant\n%s", out.String(), want)
	}
}

func TestRunNoFile(t *testing.T) {
	err := run([]string{"missing.log"}, nil, &strings.Builder{})
	if err == nil {
		t.Error("run with a missing file returned no error")
	}
}
```

The sample holds what goes wrong in real life: a failure, a 404 that is **not** the server's failure, two paths with equal counts, and a last line that was cut off.

## Try it on a large log | the real run | many megabytes, a few of memory

This small program writes a log with half a million lines:

```go test file=gen/main.go quiet
package main

import (
	"bufio"
	"fmt"
	"os"
)

func main() {
	w := bufio.NewWriter(os.Stdout)
	defer w.Flush()
	paths := []string{"/tea", "/cart", "/tea", "/", "/tea", "/orders"}
	for i := range 500_000 {
		status := 200
		if i%97 == 0 {
			status = 503
		}
		fmt.Fprintf(w, `{"msg":"finished","path":%q,"status":%d}`+"\n",
			paths[i*7%len(paths)], status)
	}
}
```

```sh run with=stats.go,main.go,gen/main.go vary
$ go run ./gen > big.log
$ ls -lh big.log | cut -d' ' -f5
$ go build -o logtop .
$ time ./logtop -n 2 big.log
$ gzip -c big.log | gunzip | ./logtop -n 1
$ GODEBUG=gctrace=1 ./logtop big.log 2>&1 | grep '^gc ' | tail -1
$ ./logtop -n many; echo "exit code $?"
```

It reads from a file or from a **pipe**, where another program unpacks for it. The line that begins with `gc` comes from the garbage collector during its last round. The three numbers before `MB` are the heap at the start of the round, at its end, and what was still in use: a few megabytes, for a file of 23. A log a hundred times as long would show the same. Wrong flags get an answer that helps, and exit code 1 tells other programs that it failed.

::: trap A line longer than the scanner allows
`bufio.Scanner` gives up at a line of 64 KB or more. The loop ends as if the file were over, and only `sc.Err()` tells you.

```go run
long := strings.Repeat("x", 70_000)
sc := bufio.NewScanner(strings.NewReader("one\n" + long + "\ntwo\n"))
n := 0
for sc.Scan() {
	n++
}
fmt.Println(n, "lines,", sc.Err())
```

`count` returns this error, so `logtop` says that it stopped early in place of showing wrong numbers. If your lines can be long, call `sc.Buffer(nil, 1<<20)` before the loop.
:::

::: predict Which line uses more memory when the log grows?
The log grows from one gigabyte to ten, with the same pages. What happens to the memory of `logtop`? And what if every request has a path of its own, like `/order/81273`?
---
With the same pages it stays as it is: one line, one buffer, one small map. With a new path in every line the map holds all of them and grows with the file. Then you would count the **pattern**, `/order/{id}`, and not the path.
:::

::: exercise Read .gz files too
Old logs are often packed. Write `open(name string) (io.ReadCloser, error)`, which returns an unpacking stream when the name ends in `.gz`. Closing it must close the file as well.
---
```go run
package main

import (
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
)

type packed struct {
	*gzip.Reader
	file *os.File
}

func (p packed) Close() error {
	return errors.Join(p.Reader.Close(), p.file.Close())
}

func open(name string) (io.ReadCloser, error) {
	f, err := os.Open(name)
	if err != nil || !strings.HasSuffix(name, ".gz") {
		return f, err
	}
	z, err := gzip.NewReader(f)
	if err != nil {
		f.Close()
		return nil, err
	}
	return packed{z, f}, nil
}

func main() {
	f, _ := os.Create("old.gz")
	z := gzip.NewWriter(f)
	fmt.Fprint(z, "/tea")
	fmt.Println(errors.Join(z.Close(), f.Close()))

	r, err := open("old.gz")
	if err != nil {
		fmt.Println(err)
		return
	}
	text, err := io.ReadAll(r)
	fmt.Println(string(text), err, r.Close())
}
```

`packed` [embeds](@embedding) the gzip reader, so it has its `Read`, and brings a `Close` of its own that closes both. In `run`, replace `os.Open` by `open`, and nothing else changes.
:::

::: quiz Why does run take an io.Reader and an io.Writer, and not a file name only?
- [ ] Because files are slow
- [x] So that a test, a pipe and a file can all be used in the same way
- [ ] Because flag needs it
---
The function says what it needs, a stream in and a stream out, and does not care where they come from. That one decision makes it testable and useful in a pipe.
:::
