---
title: "Your first program, and who reads it"
key: Program
lead: A program is a text file with instructions. You write it in words, and a compiler turns it into numbers that the computer can follow. Here you write one, run it, and see both sides.
hook: "The compiler is a translator: it reads the text that you wrote and hands the machine a page in the machine's own language."
roots: bytes, change
links: "go-tool: the command that builds, formats and checks your program; packages: what the word package means in a larger program; what-is-a-backend: a server is a program too, one that does not stop by itself"
terms: "source code = the program text that people write and read; compiler = a program that translates source code into machine code; machine code = instructions as numbers, which a processor can run directly; string = a piece of text, written between double quotes; function = a named group of instructions"
docs: "Tutorial: Get started with Go | https://go.dev/doc/tutorial/getting-started"
---
```scene alt="Mo, the compiler, stands between two pages. On the left is a line of Go that a person wrote. On the right are rows of numbers for the computer."
ground(204); paper(6,92,104,56,'fmt.Println(\n  "Hello")',{size:12.5}); person(158,202,{who:'mo',mood:'happy',pose:'both',say:'I translate'}); cells(214,92,['49','3b','66'],{cw:31,h:28,fill:'y',size:14}); cells(214,120,['10','76','45'],{cw:31,h:28,fill:'y',size:14}); text(56,172,'you wrote this',{size:14}); text(260,172,'the machine\nruns this',{size:14})
```

::: why
The part of a computer that does the work is the **processor**. It can add, compare, copy and jump, and it takes its orders as numbers. Those numbers are hard to write and harder to read, and every kind of processor has its own. People need words, names and lines that they can still understand next year. So we write a text for people, and let a program translate it for the machine. That program is the **compiler**.
:::

## A program is a text file | a text file | you write main.go, Go runs it

Make a folder. In it, make a file called `main.go`, and type these seven lines. Type them, do not paste them: your fingers learn too.

```go run type file=main.go
package main

import "fmt"

func main() {
	fmt.Println("Hello")
}
```

Open a terminal in that folder and write `go run main.go`. The word Hello appears. You are now a person who has written a Go program.

The space before `fmt` is made with the Tab key. Go does not need it, but people do: it shows that the line belongs inside `main`.

## Every line has a job | read each line | package, import, main, then steps

- `package main` says which **package** this file belongs to. A package is a group of Go files in one folder. The name `main` is special: it makes a program that can be started.
- `import "fmt"` asks for a package that somebody else wrote. `fmt` comes with Go. The name is short for "format", and it can print.
- `func main() {` begins a **function**, a named group of instructions. When a Go program starts, it runs the function `main`. The braces `{` and `}` show where it begins and ends.
- `fmt.Println("Hello")` is one instruction: from `fmt`, use `Println` (print line). What it should print stands between the brackets `(` and `)`.
- The text between double quotes is a **string**. The quotes show where the text begins and ends. They are not printed.

Instructions run one after the other, from top to bottom:

```scene w=640 h=150 alt="The same program, with a note beside each part: which package, what it needs, where it starts, what it does." cap="Four parts. You will write them in every program."
paper(14,12,300,130,'package main\nimport "fmt"\nfunc main() {\n    fmt.Println("Hello")\n}',{size:15,hl:4}); for (const [y,t,x] of [[32,'which group this file belongs to',138],[55,'what it borrows',138],[78,'where the program starts',145],[101,'what it does',250]]) { arrow([350,y],[x,y],{c:'dim',head:7}); text(360,y+5,t,{anchor:'start',size:16}); }
```

## The compiler makes the machine code | translate, then run | source code in, machine code out

`go run` does two things: it translates your file, and then it starts the result. You can do them one at a time. `go build` translates and saves the result as a new file. `-o hello` chooses its name.

```sh run with=main.go
$ go build -o hello main.go
$ ./hello
$ od -An -tx1 -N8 hello
```

The last command shows the first 8 bytes of the new file as numbers. A **byte** is a small number, and everything in a computer is stored as bytes. The file `hello` is not for your eyes any more. In return, it runs without the source code, and even without Go on that machine.

(`od` is a small tool on Linux and macOS. On Windows the file is called `hello.exe`, and you can leave this command out.)

::: watch One step after the other
```go run
package main

import "fmt"

func main() {
	fmt.Println("Boil the water")
	fmt.Println("Add the tea")
	fmt.Println("Wait")
}
```
@ 6 |  | The first instruction in `main` has run. The others have not.
@ 7 |  | Then the next line. The order is the one in which you wrote them.
@ 8 |  | After the last line, `main` ends, and the program ends with it.
:::

## The compiler reads all of it first | checked first | one mistake, and nothing runs

A person would understand `Printline`. The compiler does not guess.

```go error="undefined: fmt.Printline"
package main

import "fmt"

func main() {
	fmt.Println("Hello")
	fmt.Printline("Goodbye")
}
```

Read the message from left to right: the file, the line, the place in the line, and then what is wrong. `undefined` means: I know no such name. Notice that Hello was not printed either. The compiler checks the whole text **before** anything runs, so a wrong name is found at your desk and not at midnight on a server.

::: trap Capital letters count
`Println` and `println` are different names. So are `main` and `Main`. If Go says a name is undefined, compare it letter by letter first.

```go error="undefined: fmt.println"
package main

import "fmt"

func main() {
	fmt.println("Hello")
}
```
:::

::: predict What is printed, and in which order?
```go run
package main

import "fmt"

func main() {
	fmt.Println("one")
	// fmt.Println("two")
	fmt.Println("three", "four")
}
```
---
A line that starts with `//` is a **comment**: a note for people. The compiler skips it, so "two" never appears. `Println` puts a space between the things you give it, and ends the line.
:::

::: exercise Introduce yourself
Change the program so that it prints three lines: your name, your city, and one reason why you want to learn Go.
---
```go run
package main

import "fmt"

func main() {
	fmt.Println("My name is Asha.")
	fmt.Println("I live in Pune.")
	fmt.Println("I want to understand how servers work.")
}
```
:::

::: quiz Why does Go need a compiler?
- [ ] To make the text of the program shorter
- [x] Because the processor runs numbers, and people write words
- [ ] Because a computer cannot store text files
---
A computer stores text very well: `main.go` is a text. But the processor cannot follow it. The compiler turns the words into instructions that this kind of processor knows.
:::
