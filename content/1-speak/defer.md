---
title: "Defer: promise it now, do it on the way out"
key: Defer
lead: What you open, you must close, whichever way you leave. Defer lets you write the closing right beside the opening, and Go carries it out when the function ends.
hook: "Defer is a promise that you make at the entrance: when I leave, I switch off the light, whichever door I take."
roots: failure, change
links: "panic: deferred calls run even when a function is stopped by a panic; mutex: lock, and defer the unlock in the next line; transactions: defer the rollback, and an early return cannot leave a mess; graceful-shutdown: tidying up when a whole server stops"
terms: "defer = to put off a call until the surrounding function returns; deferred call = a call that waits for the end of the function; resource = something you borrow and must give back, such as an open file or a connection; last in, first out = the newest one is dealt with first"
docs: "Defer, Panic, and Recover | https://go.dev/blog/defer-panic-and-recover; Defer in Effective Go | https://go.dev/doc/effective_go#defer"
---
```scene alt="Kabir walks towards an open door. On the wall hangs a note: light off. Above, a lamp is still on. Kabir says: when I leave."
ground(204); line(150,8,150,30); path('M136 46L143 30H157L164 46Z',{fill:'y'}); for (const [x,y] of [[132,54],[150,60],[168,54]]) line(x,y,x+(x-150)*.35,y+9,{c:'dim'}); person(74,202,{who:'kabir',look:'r',walk:true,mood:'happy',say:'When I leave',sx:66}); paper(136,92,92,50,'defer\nlight off',{size:12.5}); door(272,203,{open:true})
```

::: why
A program borrows things: an open file, a connection to a database, a lock. The operating system has only so many of them, so everything borrowed has to be given back. But a function can end in several places: at an early return, at the end, or in the middle because something broke. If you must remember the closing at each exit, one day you will forget one. Such a leak does not hurt at once. It stops your server some weeks later, on a busy day.
:::

## Say it now, do it at the end | defer | runs when the function returns

```go run type hl=3
func visit(name string) {
	fmt.Println("open the door for", name)
	defer fmt.Println("close the door behind", name)

	if name == "" {
		fmt.Println("nobody there")
		return
	}
	fmt.Println("drink tea")
}

visit("Asha")
visit("")
```

`defer` stands in front of a call. The call is not made now. It is made when the **function** returns, whichever way it takes. The second visit left early, and the door was closed there as well.

The gain is for the reader: opening and closing stand next to each other. Nobody has to search the function for all its exits. This is how it looks with a real file:

```go run vary
func readStart(path string) (int, error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer f.Close()

	text := make([]byte, 100)
	return f.Read(text)
}

fmt.Println(readStart("go.mod"))
fmt.Println(readStart("no-such-file"))
```

First ask for the error, then defer the closing. If the file never opened, there is nothing to close. (`make([]byte, 100)` prepares room for 100 bytes, and `f.Read` puts the start of the file there and says how many bytes it read.)

## The last promise first | last in, first out | undo in the opposite order

```go run type
fmt.Println("socks on")
defer fmt.Println("socks off")
fmt.Println("shoes on")
defer fmt.Println("shoes off")
fmt.Println("walk")
```

Deferred calls wait on a pile, and the newest lies on top. This is the order you need, because later things often depend on earlier ones. Nobody can take off the socks while the shoes are still on.

```scene w=640 h=190 alt="Three notes are put on a pile: open file, lock, connect. At the end they are taken off from the top: disconnect, unlock, close file." cap="Put on the pile from bottom to top. Taken off from top to bottom."
for (const [i,t] of ['close file','unlock','disconnect'].entries()) { box(60,136-i*42,170,34,t,{fill:['w','p','y'][i],size:16}); box(410,136-i*42,170,34,t,{fill:['w','p','y'][i],size:16}); text(36,159-i*42,String(i+1)+'.',{size:16}); text(604,159-i*42,String(3-i)+'.',{size:16}); } text(145,34,'while you work',{size:16}); text(495,34,'on the way out',{size:16}); arrow([262,146],[262,60],{c:'dim'}); arrow([378,60],[378,146],{c:'dim'}); text(320,108,'return',{mono:true,size:17})
```

## The values are taken now | arguments at once | only the call itself waits

::: watch What did defer write down?
```go run
func work() {
	step := 1
	defer fmt.Println("deferred with step", step)
	step = 2
	fmt.Println("working at step", step)
}

work()
```
@ 2 | step | One variable, value 1.
@ 3 | step | `defer` works out the arguments **now** and notes "step 1".
@ 4 | step | The variable moves on. The note does not.
@ 5 | step | The normal line prints 2.
@ 8 |  | `work` has returned, and the note was carried out with the old value.
:::

If you want the value at the end, defer a [closure](@closures). It has no arguments, so it reads the variable when it runs:

```go run
start := 1
defer func() { fmt.Println("at the end:", start) }()
start = 5
```

The `()` after the closing brace is needed: `defer` wants a call, not only a function.

::: trap Defer inside a loop
A deferred call waits for the end of the **function**, not of the round:

```go run
for i := range 3 {
	fmt.Println("open file", i)
	defer fmt.Println("close file", i)
}
fmt.Println("all rounds done")
```

With three files that is harmless. With very many, the system refuses to open the next one. Move the work of one round into a function of its own, and each file is closed before the next one opens:

```go run
func handle(i int) {
	fmt.Println("open file", i)
	defer fmt.Println("close file", i)
}

for i := range 3 {
	handle(i)
}
```
:::

::: note When a deferred call does not run
`os.Exit` ends the program at once, and `log.Fatal` calls it. Then nothing deferred runs. The same is true if the machine loses power. Defer keeps a function tidy. It does not protect data against a crash.
:::

::: predict In which order?
```go run
func greet() string {
	defer fmt.Println("B")
	fmt.Println("A")
	return "C"
}

fmt.Println(greet())
```
---
`greet` prints A. At `return` the result "C" is fixed, then the deferred call prints B. Only after that does the caller get the result and print C.
:::

::: exercise Matching brackets
Write a function `tag(name string)` that prints `<name>` at once and `</name>` when it ends, with the word `text` between them.
---
```go run
func tag(name string) {
	fmt.Println("<" + name + ">")
	defer fmt.Println("</" + name + ">")
	fmt.Println("text")
}

tag("p")
```
:::

::: quiz A function defers A, then B, then C. In which order do they run?
- [ ] A, B, C
- [ ] In any order
- [x] C, B, A
---
Last in, first out. What was set up last may depend on what was there before, so it has to go first.
:::
