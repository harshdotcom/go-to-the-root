---
title: "Streams: read a little, pass it on"
key: Stream
lead: A file, a network cable and a compressed archive all look the same to Go. Something you can read from, a little at a time. That is how a small program handles data that is larger than its memory.
hook: "A hose waters the whole garden, although it never holds more than a few glasses of water."
roots: bytes, distance
links: "slices: the reader fills the slice that you hand it; small-interfaces: Reader and Writer have one method each; tcp: a connection is a Reader and a Writer; requests-responses: a request body is a stream that you can read once"
terms: "stream = data that comes piece by piece, in order; Reader = anything with a Read method that fills a slice; Writer = anything with a Write method that takes a slice; EOF = end of file, the error that says that nothing more will come; buffer = a small piece of memory where data waits"
docs: "Package io | https://pkg.go.dev/io; Package bufio | https://pkg.go.dev/bufio; Package compress/gzip | https://pkg.go.dev/compress/gzip"
---
```scene alt="Ravi waters a row of plants with a long thin hose that comes from a huge tank."
ground(204); box(8,70,72,134,'100 GB',{fill:'b',size:15}); path('M80 188C108 188 100 200 126 200C156 200 150 168 172 158C184 152 192 150 200 146',{sw:7}); path('M80 188C108 188 100 200 126 200C156 200 150 168 172 158C184 152 192 150 200 146',{c:'b',sw:3}); person(170,202,{who:'ravi',look:'r',mood:'happy',pose:'hold',hr:[200,146]}); path('M206 143Q232 126 252 160M206 146Q228 138 240 166M206 141Q240 116 268 158',{c:'b',sw:2}); for(const x of [240,268,296]) { path(`M${x} 204V178`,{c:'g'}); path(`M${x} 190Q${x-14} 186 ${x-12} 176Q${x-2} 178 ${x} 190Q${x+14} 186 ${x+12} 176Q${x+2} 178 ${x} 190Z`,{fill:'g'}); } text(118,180,'32 KB',{size:14})
```

::: why
Memory is small beside a disk, and small beside what a network can bring in a day. Data also does not arrive all at once: a cable hands you a few bytes, then a few more. If a program insists on having everything before it starts, it waits too long and may run out of memory. So do as the cable does. Take a piece, work on it, let it go, take the next.
:::

## Read fills the slice you bring | Read(p) | n bytes came, and perhaps an error like EOF

A **Reader** is anything with this one method:

```go plain
type Reader interface {
	Read(p []byte) (n int, err error)
}
```

You bring a [slice](@slices). `Read` puts up to `len(p)` bytes into it and says how many. Fewer is normal. When nothing more will come, it returns the error `io.EOF`.

::: watch Four bytes at a time
```go run
r := strings.NewReader("hello, Go!")
p := make([]byte, 4)
for {
	n, err := r.Read(p)
	if err == io.EOF {
		break
	}
	fmt.Printf("%d %q\n", n, p[:n])
}
```
@ 4 | n, err, p | The first four bytes are in the slice.
@ 4 | n, err, p | The same slice again. The old bytes are written over.
@ 4 | n, err, p | Only two bytes were left. The other two are **old**: use `p[:n]`, never all of `p`.
@ 4 | n, err | Nothing more. `io.EOF` is no accident, it is how a stream says "that was all".
:::

This Reader reports the end in a call of its own. Others may give you the last bytes **and** `io.EOF` in the same call. So a loop that must work with every Reader uses `p[:n]` first and looks at the error after that.

A **Writer** is the other end: `Write(p []byte) (n int, err error)`.

## io.Copy joins two ends | io.Copy | any Reader to any Writer, piece by piece

You rarely write that loop yourself. `io.Copy(dst, src)` does it with one small **buffer**, usually 32 KB, however long the stream is. Here 200 million bytes run through a checksum, and we count how much memory was used:

```go run vary type
type zeros struct{}

func (zeros) Read(p []byte) (int, error) {
	clear(p)
	return len(p), nil
}

func used(f func()) uint64 {
	var a, b runtime.MemStats
	runtime.ReadMemStats(&a)
	f()
	runtime.ReadMemStats(&b)
	return (b.TotalAlloc - a.TotalAlloc) / 1024
}

const size = 200_000_000
copied := used(func() {
	io.Copy(sha256.New(), io.LimitReader(zeros{}, size))
})
all := used(func() {
	data, _ := io.ReadAll(io.LimitReader(zeros{}, size))
	sha256.Sum256(data)
})
fmt.Println("io.Copy:   ", copied, "KB")
fmt.Println("io.ReadAll:", all, "KB")
```

`zeros` is a stream that never ends, and `io.LimitReader` cuts it off. The checksum is a Writer. None of them knows the others. `io.ReadAll` is fine when you know that the data is small. For a stranger's data you do not know that.

## Put filters into the pipe | wrap it | a Reader around a Reader is a Reader

A Reader can take its bytes from another Reader and change them on the way. So you build a pipe out of ready parts:

```go run
package main

import (
	"bufio"
	"compress/gzip"
	"fmt"
	"os"
)

func save(name string) error {
	f, err := os.Create(name)
	if err != nil {
		return err
	}
	defer f.Close()
	z := gzip.NewWriter(f)
	for i := range 50_000 {
		fmt.Fprintln(z, "GET /cart", i)
	}
	if err := z.Close(); err != nil {
		return err
	}
	return f.Close()
}

func count(name string) (int, error) {
	f, err := os.Open(name)
	if err != nil {
		return 0, err
	}
	defer f.Close()
	z, err := gzip.NewReader(f)
	if err != nil {
		return 0, err
	}
	lines, sc := 0, bufio.NewScanner(z)
	for sc.Scan() {
		lines++
	}
	return lines, sc.Err()
}

func main() {
	fmt.Println(save("log.gz"))
	fmt.Println(count("log.gz"))
}
```

Reading: file, then `gzip`, then `bufio.Scanner`, which cuts the stream into lines. No unpacked copy of the file ever exists, neither on disk nor in memory. A line has to be shorter than 64 KB. For longer ones give the scanner more room with `sc.Buffer`, and always ask `sc.Err()` after the loop.

## The last bytes leave at the end | Flush and Close | they can fail, so look at the error

Writing to a disk costs a call to the operating system. `bufio.NewWriter` collects small writes and hands them over in one piece, by default 4096 bytes. The rest waits in the buffer until you say **Flush**.

```go run
f, _ := os.Create("notes.txt")
w := bufio.NewWriter(f)
fmt.Fprintln(w, "remember the milk")

before, _ := os.ReadFile("notes.txt")
w.Flush()
after, _ := os.ReadFile("notes.txt")
fmt.Printf("%q\n%q\n", before, after)
```

`gzip` also writes its last part only in `Close`, together with a checksum. Close from the inside out: first the filter, then the file. When you **write**, the error of `Close` matters, because it may be the first news that the disk is full. That is why `save` returns it. The `defer f.Close()` is there for the early exits, and closing a file twice does no harm.

::: trap Using the whole slice
`n` says how much is new. If you write `p` instead of `p[:n]`, old bytes come along:

```go run
r := strings.NewReader("hello, Go!")
p := make([]byte, 4)
for {
	n, err := r.Read(p)
	if err == io.EOF {
		break
	}
	_ = n
	fmt.Print(string(p))
}
```

The text has ten bytes, and twelve were printed.
:::

::: predict What does the second ReadAll return?
```go run
r := strings.NewReader("one time only")
first, _ := io.ReadAll(r)
second, err := io.ReadAll(r)
fmt.Printf("%q\n%q %v\n", first, second, err)
```
---
Nothing, and no error. A stream moves forward only. What was read is gone from it, and `io.ReadAll` treats the end as normal. You will meet this with [request bodies](@requests-responses).
:::

::: exercise A Writer that counts
Write a type `counter` that counts the bytes written to it and keeps none. Find out with it how long the JSON or the text of something is, using `fmt.Fprint`.
---
```go run
type counter int

func (c *counter) Write(p []byte) (int, error) {
	*c += counter(len(p))
	return len(p), nil
}

var c counter
fmt.Fprint(&c, "hello, ", 2027)
fmt.Println(c)
```

A Writer must return `len(p)` when all went well. One method, and everything that writes can write to it.
:::

::: quiz A log file has 50 GB, your machine 8 GB of memory. How do you count its lines?
- [ ] Read it with os.ReadFile and split it at the line ends
- [x] Open it, put a bufio.Scanner on it and count
- [ ] Buy more memory
---
The scanner holds one line and a small buffer, whatever the size of the file. `os.ReadFile` would try to bring 50 GB into memory first.
:::
