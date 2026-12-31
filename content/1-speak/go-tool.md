---
title: "One command: go"
key: Go tool
lead: One command builds, formats, checks and explains your programs. What it builds is a single file that you can carry to another machine, even to another kind of machine.
hook: "A Go program travels like a packed lunch: everything it needs is in the box, so nobody has to cook at the other end."
roots: bytes, change
links: "modules: go.mod can also name code by other people; style: why the formatting is left to the tool; containers: one file that needs nothing makes a very small container; releases: how that one file gets to a server"
terms: "module = a folder of Go code with a go.mod file that gives it a name; binary = a file with machine code that you can start; cross-compiling = building on one kind of machine for another kind; standard library = the packages that come with Go"
docs: "The go command | https://pkg.go.dev/cmd/go; Target system: GOOS and GOARCH | https://go.dev/doc/install/source#environment"
---
```scene alt="Ravi hands Mo a closed lunch box labelled shop. Mo asks if anything else is needed, and Ravi says: it is all inside."
ground(204); person(74,202,{who:'ravi',look:'r',pose:'give',mood:'happy',say:'All inside',sx:58}); person(248,202,{who:'mo',look:'l',pose:'give',mood:'happy',say:'What else do I need?',sx:220,sy:6}); box(118,112,84,46,'shop',{fill:'y',mono:true,size:17,r:8}); path('M146 112V104H174V112'); text(160,180,'one file',{size:15,c:'soft'})
```

::: why
Between your text and a program that runs on a server there are many small jobs: translate the files, collect the packages they use, join everything, keep the code readable, look for mistakes. When each team picks its own tools for this, a new person needs days before the first build works, and a server must be prepared for every program. Go answers with one command that does all of these jobs, and with one file as the result.
:::

## A project has a name | go.mod | go mod init names the project

`go run main.go` was fine for one file. A real project is a folder, and its name is written in a file called `go.mod`. One command makes it:

```sh run
$ mkdir shop
$ cd shop
$ go mod init example.com/shop
$ cat go.mod
```

A folder with a `go.mod` file is called a **module**. The first line of the file is its name. Many people use the web address where the code will live, but `example.com/shop` is fine for learning. The last line says which version of Go the code is written for. Yours shows your version.

From now on you do not name files. In the folder, `go run .` runs the program there. The dot means "this folder".

## Build makes one file | one binary | build once, carry one file

```go run type file=main.go
package main

import "fmt"

func main() {
	fmt.Println("The shop is open.")
}
```

```sh run with=main.go
$ go build -o shop .
$ ls
$ ./shop
$ file shop | cut -c1-77
```

`shop` is a **binary**: a file with machine code that you can start. `file` tells what kind of file something is (`cut` only shortens its long answer). Look for the words "statically linked". They mean that all the code the program uses, `fmt` included, is **inside** this file. The machine that runs it does not need Go, and does not need any extra packages. (This was a Linux machine. On a Mac `file` answers with other words, and Windows has no such command, but the packages are inside there too.)

`go run .` builds a binary too, but puts it in a temporary place and starts it at once. Use `go run` while you write, and `go build` when you want to keep the result.

::: note When a program uses C
Some packages use code written in C. Then the binary may need libraries of the system it runs on. The package `net`, which every server uses, can do this on Linux when a C compiler is installed. Build with `CGO_ENABLED=0` in front, and you get the one file that needs nothing, as in [containers](@containers).
:::

## Fmt and vet read along | fmt and vet | fmt: how it looks, vet: likely bugs

`go fmt` puts your code into the one common form: tabs, spaces, lines. Nobody has to discuss it, and all Go code looks familiar.

`go vet` looks for code that compiles but is probably wrong. Here is one such program. `Printf` prints a text with holes in it. `%s` is a hole for a string, and `\n` ends the line. There are two holes, but only one string:

```go run novet file=greet.go
package main

import "fmt"

func main() {
	fmt.Printf("%s meets %s\n", "Asha")
}
```

It runs, and prints nonsense. `go vet` sees the mistake without running anything:

```sh run with=greet.go exit=1
$ go vet .
```

It names the line and tells you what is missing. Many editors can run both tools each time you save a file.

`go doc` is the third helper. It explains any function of the **standard library**, the packages that come with Go:

```sh run
$ go doc strings.ToUpper
```

## Build for another machine | GOOS, GOARCH | which system, which processor

Machine code is made for one kind of processor and one operating system. Two settings choose them: `GOOS` is the system, `GOARCH` is the processor.

```sh run with=main.go
$ GOOS=windows GOARCH=amd64 go build -o shop.exe .
$ GOOS=darwin GOARCH=arm64 go build -o shop-mac .
$ GOOS=linux GOARCH=arm64 go build -o shop-arm .
$ file shop.exe shop-mac shop-arm | cut -c1-60
```

One Linux machine has made a program for Windows, for a new Mac (`darwin` is the system under macOS) and for a server with an ARM processor. This is **cross-compiling**. It is why you can write on a laptop and send the finished file to a server of another kind.

```scene w=640 h=190 alt="One source folder on the left. Three arrows lead to three files, for Windows, for Mac and for a Linux server." cap="One text, three translations."
paper(14,56,130,80,'main.go\ngo.mod',{size:15}); const g=box(206,66,110,60,'go build',{fill:'y',mono:true,size:16}); arrow([148,96],[200,96]); for (const [y,n,t] of [[14,'shop.exe','windows, amd64'],[75,'shop-mac','darwin, arm64'],[136,'shop-arm','linux, arm64']]) { arrow([320,96],[378,y+20]); box(384,y,100,40,n,{mono:true,size:14,fill:'w'}); text(496,y+25,t,{anchor:'start',size:14.5}); }
```

::: trap The file from the other machine
You build on a Mac, copy the file to a Linux server, and the server says `cannot execute binary file: Exec format error`. The file is not broken. It is a translation for the wrong reader. Build it again with `GOOS=linux` and the `GOARCH` of the server.
:::

::: predict What does the server need?
You copy the Linux binary `shop` to a new Linux server with the same kind of processor. Go is not installed there, and `main.go` stays at home. Will the program run?
---
Yes. The source code and Go are needed to **make** the binary, not to run it. Everything that this program uses is inside the file.
:::

::: exercise Ask the tool
Use `go doc` to find out what `strings.Repeat` does. Then write a program that prints a line of 20 equals signs.
---
```sh run
$ go doc strings.Repeat
```

```go run
package main

import (
	"fmt"
	"strings"
)

func main() {
	fmt.Println(strings.Repeat("=", 20))
}
```

Two packages are imported here, so the names stand in brackets, one on each line.
:::

::: quiz Your program compiles, but `go vet` complains. What does that tell you?
- [ ] The compiler has a bug
- [ ] The program cannot be started
- [x] The code is allowed, but probably does not do what you mean
---
The compiler asks: is this correct Go? Vet asks: would a person write this on purpose? Both questions are worth a second of your time.
:::
