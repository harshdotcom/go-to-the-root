---
title: "Style: write for the person who comes after you"
key: Style
lead: Go code looks much the same everywhere, and that is on purpose. A few habits and three small tools take away most of the discussion.
hook: "All road signs of a country look alike. So the driver can think about the road, and not about the signs."
roots: change
links: "go-tool: the same command formats, checks and repairs; errors: early returns keep the main path on the left; small-interfaces: names that end in -er; project-layout: the same care, for folders"
terms: "gofmt = the tool that gives Go code its one form; doc comment = a comment directly above a declaration, shown by go doc; modernizer = a check in go fix that replaces old ways of writing by newer ones; idiom = the way people who know the language say it"
docs: "Effective Go | https://go.dev/doc/effective_go; Go Code Review Comments | https://go.dev/wiki/CodeReviewComments; Using go fix to modernize Go code | https://go.dev/blog/gofix"
---
```scene alt="Tara drives a small car along a road. Three signs of the same form stand beside it. She looks at the road and is relaxed."
ground(204); line(10,184,310,184,{dash:true,c:'dim'}); const s=(x,t,f)=>{ line(x,176,x,120); ring(x,104,21,21,{fill:f}); text(x,110,t,{size:17,free:true}); }; s(168,'30','w'); s(226,'50','w'); s(284,'30','w'); path('M22 190V168L44 162L58 138H102L118 162L144 170V190Z',{fill:'b'}); path('M64 143H98L110 162H54Z',{fill:'w'}); ring(50,190,12,12,{fill:'k'}); ring(118,190,12,12,{fill:'k'}); ring(50,190,4,4,{fill:'p'}); ring(118,190,4,4,{fill:'p'}); ring(80,142,13,13,{fill:'p'}); path('M92 134C84 122 64 124 66 150L73 152C74 144 78 140 92 134Z',{fill:'k'}); dot(82,142,1.7); dot(89,142,1.7); path('M81 148Q86 152 90 147',{sw:1.6}); bubble(74,76,'Quiet today.',[86,122])
```

::: why
A line of code is written once and read many times, often by someone in a hurry who does not know you. Every unusual form costs that reader a moment: is it different because it means something, or because the writer liked it? If all code has the same form, only the meaning is left to look at. So the form should not be a matter of taste. It should be decided once, by a tool, for everyone.
:::

## The form is settled | gofmt | one form for all, made by a tool

```go test file=price.go quiet nofmt
package price
func Total( cents,n int )int{
	if n<0{ return 0 }
	sum:=cents*n
	return sum }
```

```sh run with=price.go
$ gofmt price.go
```

**gofmt** has no settings for your taste, and that is its best feature. `go fmt ./...` rewrites all files of a module. Let your editor run it on every save, and never think about it again.

## Names: near is short, far is long | names | the farther from its birth, the longer

A name is read where it is **used**. If its declaration is two lines away, `i`, `n` or `b` is enough. If it is a package away, it has to explain itself.

```go run type
package main

import "fmt"

// MaxRetries is the number of times a message is sent again.
const MaxRetries = 3

type Mailbox struct {
	owner  string
	unread []string
}

func (m *Mailbox) Owner() string { return m.owner }

func (m *Mailbox) Longest() string {
	best := ""
	for _, s := range m.unread {
		if len(s) > len(best) {
			best = s
		}
	}
	return best
}

func main() {
	m := Mailbox{"Asha", []string{"hi", "see you", "yes"}}
	fmt.Println(m.Owner(), m.Longest(), MaxRetries)
}
```

A few habits that Go readers expect:

- words are joined as `maxRetries`, with no underscores, and short forms keep one height: `userID`, `ServeHTTP`,
- a method that returns the field `owner` is called `Owner`, not `GetOwner`,
- the receiver is a letter or two and the same in every method, never `this` or `self`,
- the package name is part of the name: `http.Server` and not `http.HTTPServer`.

## Comments say why | the why | the code says what it does already

```go plain
// add one to n
n++

// The first row of the file is a heading, so skip it.
n++
```

The first comment repeats the code. The second one tells you what the code cannot say. Write down reasons, limits and surprises. Comments above exported names are **doc comments**: full sentences that begin with the name, like the one for `MaxRetries`. `go doc` and pkg.go.dev show them.

And keep the main path on the left. Deal with the error, return, and go on without an `else`:

```go plain
f, err := os.Open(name)
if err != nil {
	return err
}
// the normal case goes on here
```

## Let tools read first | go vet, go fix | finds mistakes, brings in the new ways

`go vet` finds code that compiles and is still most likely wrong:

```go test file=note.go quiet args="-vet=off"
package note

import "fmt"

func Note(name string, n int) string {
	return fmt.Sprintf("%d has %d messages", name, n)
}
```

```sh run with=note.go exit=1
$ go vet
```

Go also gets better ways to say things. `go fix` finds the old way and offers the new one. With `-diff` it only shows what it would change:

```go test file=old.go quiet
package old

func Cap(xs []int, limit int) []interface{} {
	var out []interface{}
	for i := 0; i < len(xs); i++ {
		x := xs[i]
		if x > limit {
			x = limit
		}
		out = append(out, x)
	}
	return out
}
```

```sh run with=old.go exit=1
$ go fix -diff
```

These parts of `go fix` are called **modernizers**. Run it after you move to a new Go version, in a commit of its own, and read what it did.

::: note Two texts worth an evening each
[Effective Go](https://go.dev/doc/effective_go) explains the thinking behind the habits. It was written in 2009 and says itself that it does not cover newer things such as modules and generics. [Go Code Review Comments](https://go.dev/wiki/CodeReviewComments) is a short list of remarks that reviewers make again and again.
:::

::: trap Clever in one line
A dense line makes you proud today and puzzles you in a month. When you have to read a line twice, take it apart and give the middle results names. Plain code is no sign of a beginner. It takes the most practice.
:::

::: predict Which of the two names is too long, and which too short?
```go plain
for indexOfCurrentElement := range names {
	fmt.Println(names[indexOfCurrentElement])
}

var t = 30 * time.Second // used in six files of the package
```
---
The loop variable lives for three lines, so `i` says enough. `t` is seen in six files, far from its comment, so call it `requestTimeout`. Length follows distance.
:::

::: exercise Clean this up
The code works. Repair the names, the form and the comment, without changing what it does.

```go plain
// this function gets the user name
func (this *user) Get_name() string {
	if this.name != "" {
		return this.name
	} else {
		return "guest"
	}
}
```
---
```go run
type user struct {
	name string
}

// Name returns "guest" for people who are not signed in.
func (u *user) Name() string {
	if u.name == "" {
		return "guest"
	}
	return u.name
}

fmt.Println((&user{}).Name(), (&user{name: "Zoya"}).Name())
```

The special case leaves first, the normal case stands at the left edge, and the comment says what you could not guess from the name.
:::

::: quiz Your team argues about where the braces should go. What do you do?
- [x] Run gofmt and talk about something else
- [ ] Vote, and write the result down
- [ ] Let each file keep the style of its author
---
gofmt gives the same answer to everyone. The time is better spent on names, borders and reasons, which no tool can choose for you.
:::
