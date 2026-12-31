---
title: "Small interfaces: Reader and Writer"
key: Small interface
lead: The most useful interfaces in Go have one method. Two of them, for bytes that come and bytes that go, connect files, networks, compression and tests like pipes.
hook: "The hose does not care which tap it hangs on, or which bucket it fills."
roots: change, bytes
links: "interfaces: the idea, here kept as small as possible; streams: a whole lesson on moving bytes piece by piece; requests-responses: a request body is a Reader and the answer is a Writer; fakes: the smaller the interface, the shorter the stand-in"
terms: "io.Reader = anything that can fill a byte slice you hand it; io.Writer = anything that takes a byte slice; io.EOF = the error value that means the end was reached; consumer = the code that uses an interface"
docs: "Package io | https://pkg.go.dev/io#Reader; Code review comments: Interfaces | https://go.dev/wiki/CodeReviewComments#interfaces"
---
```scene alt="A hose connects a water tap on the left with a bucket on the right. Meera holds the hose in the middle."
ground(204); line(20,30,20,204,{c:'dim'}); path('M20 84H58V104M58 84Q70 84 70 100',{}); box(50,98,28,16,'',{fill:'s',r:3}); path('M46 72H70M58 72V84'); person(160,202,{who:'meera',look:'r',mood:'happy',pose:'hold'}); path('M64 114C64 176 120 168 140 146S176 132 192 138S236 126 246 146',{c:'b',sw:6}); path('M224 158H290L282 203H232Z',{fill:'w'}); path('M228 176H286L282 203H232Z',{fill:'b'}); path('M224 158Q257 112 290 158'); for (const y of [152,164]) dot(248,y,2.6,'b')
```

::: why
Bytes come from many places: a file, a network cable, a string in a test, a zip file. If each source had its own way of being read, every program that uses bytes would need a version for each. But all sources have one thing in common: they can give you the next few bytes. An interface that asks for that and nothing more fits all of them, also those that nobody has written yet. The less you ask, the more things fit.
:::

## Reader: fill my slice | io.Reader | fill my slice, say how many

```go plain
type Reader interface {
	Read(p []byte) (n int, err error)
}
```

You bring the [slice](@slices), and the reader puts up to `len(p)` bytes into it. It returns how many it put there. At the end it returns the error value `io.EOF` (end of file).

```go run type
func countBytes(r io.Reader) (int, error) {
	buf := make([]byte, 4)
	total := 0
	for {
		n, err := r.Read(buf)
		total += n
		if err == io.EOF {
			return total, nil
		}
		if err != nil {
			return total, err
		}
	}
}

fmt.Println(countBytes(strings.NewReader("Go to the root")))
```

`countBytes` needs 4 bytes of buffer, even if the text is as large as a disk.

::: watch One small buffer, used again and again
```go run
r := strings.NewReader("Go to the root")
buf := make([]byte, 4)
for {
	n, err := r.Read(buf)
	fmt.Printf("%q\n", buf[:n])
	if err == io.EOF {
		break
	}
}
```
@ 4 | n, buf, err | Four bytes fit, four bytes come.
@ 4 | n, buf, err | The next four **overwrite** the first four.
@ 4 x2 | n, buf[:n], buf | Two reads later, only two bytes were left. The end of `buf` is old: `ro` is still there from the read before.
@ 4 | n, err | Nothing more. Now comes `io.EOF`.
:::

Use the `n` bytes **first**, and look at `err` after. A reader may give you the last bytes and `io.EOF` in one answer.

## Writer: take these | io.Writer | takes a slice, says how many

A writer has one method too: `Write(p []byte) (n int, err error)`. Give your own type this method, and all code that asks for an `io.Writer` can write to it.

```go run
type LineCounter struct{ Lines int }

func (c *LineCounter) Write(p []byte) (int, error) {
	c.Lines += bytes.Count(p, []byte("\n"))
	return len(p), nil
}

var c LineCounter
fmt.Fprintln(&c, "first")
fmt.Fprintln(&c, "second")
io.Copy(&c, strings.NewReader("third\nfourth\n"))
fmt.Println(c.Lines)
```

`io.Copy(dst, src)` is the hose: it reads from any reader and writes to any writer until `io.EOF`.

## Take little, give all | ask little, give all | accept interfaces, return structs

Let a function ask for the smallest interface that is enough. Then the caller has the most choice. Let it **return** the real type, so that the caller can use everything it has.

```go run
type Bill struct {
	Table int
	Cents int
}

func NewBill(table int) *Bill { return &Bill{Table: table} }

func (b *Bill) Print(w io.Writer) {
	fmt.Fprintf(w, "table %d: %d.%02d\n", b.Table, b.Cents/100, b.Cents%100)
}

b := NewBill(7)
b.Cents = 1250
b.Print(os.Stdout)

var text strings.Builder
b.Print(&text)
fmt.Println("in memory:", text.Len(), "bytes")
```

The same `Print` writes to the screen, to memory, to a file, and later to a browser.

## Write it where you need it | the user defines it | the interface lives with its caller

In Go, the package that **uses** a thing usually writes the interface, not the package that offers the thing. (Interfaces that everybody needs, like `io.Writer`, stand in the standard library.) Because [nobody signs up](@interfaces), this works for types that never heard of you.

```go run
// Mailer comes from somewhere else and can do a lot.
type Mailer struct{ sent int }

func (m *Mailer) Send(to, text string) error { m.sent++; return nil }

func (m *Mailer) Attach(file string) error { return nil }

func (m *Mailer) Count() int { return m.sent }

// Sender is all that welcome needs.
type Sender interface {
	Send(to, text string) error
}

func welcome(s Sender, name string) error {
	return s.Send(name, "Hello "+name)
}

m := &Mailer{}
fmt.Println(welcome(m, "asha"), m.Count())
```

Reading `welcome`, you see at once that all it can do with `s` is send. Do not write an interface "in case we need it". Wait until there is a caller that needs less than the whole type.

::: trap The rest of the buffer
```go run hl=6 unsafe
r := strings.NewReader("Go to the root")
buf := make([]byte, 4)
for {
	n, err := r.Read(buf)
	if n > 0 {
		fmt.Print(string(buf))
	}
	if err == io.EOF {
		break
	}
}
```

The text ends in "rootro". The last read brought two bytes, and the whole buffer was printed. Always use `buf[:n]`.
:::

::: predict The same reader twice
```go run
r := strings.NewReader("hello")
a, _ := io.ReadAll(r)
b, _ := io.ReadAll(r)
fmt.Println(len(a), len(b))
```
---
A reader remembers where it is, and after the first call it stands at the end. `io.ReadAll` treats `io.EOF` as a normal end, so the second call gives no bytes and no error. The same surprise waits in web servers: the body of a request can be read once.
:::

::: exercise A writer around a writer
Write a type `Shout` that holds an `io.Writer` and is one itself. It passes everything on in capital letters. The rules of `io.Writer` say that `Write` must not change the slice it was given.
---
```go run
type Shout struct{ to io.Writer }

func (s Shout) Write(p []byte) (int, error) {
	if _, err := s.to.Write(bytes.ToUpper(p)); err != nil {
		return 0, err
	}
	return len(p), nil
}

fmt.Fprintf(Shout{os.Stdout}, "mind the %s\n", "gap")
```

`bytes.ToUpper` returns a new slice, so `p` stays as it was. Compression, encryption and counting work the same way: a writer around a writer.
:::

::: quiz Your function writes a report. Which parameter gives its callers the most choice?
- [ ] `f *os.File`
- [ ] `b *bytes.Buffer`
- [x] `w io.Writer`
---
A file and a buffer are both writers, and so are a network connection and your own types. Asking for `*os.File` would force even a test to create a file.
:::
