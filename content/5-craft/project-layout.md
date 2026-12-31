---
title: "Layout: a place for everything, and few places"
key: Layout
lead: How do you spread a program over files and folders? Start with almost nothing. Add a folder when it answers a question, and let main put the parts together.
hook: "Guests see the menu. The kitchen lies behind a door that says staff only, so the cook may move every pot without asking them."
roots: change
links: "packages: a folder is a package; modules: the module path is the beginning of every import; fakes: parts that are handed in can be replaced in a test; layers: the same idea for a whole backend; containers: why settings come from the environment"
terms: "wiring = making the parts of a program and handing them to each other; internal = a folder whose packages only the code around it may import; environment variable = a named text that the system hands to a program when it starts; configuration = settings that differ from one machine to another"
docs: "Organizing a Go module | https://go.dev/doc/modules/layout"
---
```scene alt="On the left Asha, a guest, reads a menu. In the middle a door says staff only. Behind it, Mo cooks at a stove with two pots."
ground(204); line(160,40,160,204,{sw:3}); door(160,204,{w:50,h:104}); box(133,64,54,34,'staff\nonly',{fill:'y',size:13}); person(58,202,{who:'asha',look:'r',mood:'happy',pose:'read',say:'Tea, please.'}); paper(64,122,34,42,3); path('M258 204V160H312V204Z',{fill:'s'}); path('M262 160V146H282V160Z M288 160V140H308V160Z',{fill:'b'}); path('M268 138q-5 -8 0 -14M298 132q-5 -8 0 -14',{c:'dim'}); person(222,202,{who:'mo',look:'r',mood:'happy',pose:'hold',hr:[262,142]}); text(258,62,'internal',{mono:true,size:14})
```

::: why
Code is read and changed far more often than it is written. Someone who wants to change one thing must find the place, and must know who else depends on it. Folders help with both, if there are few of them and each has a reason. Every border has a price too: a name to learn, an import to write, a decision about who may see what. So a border should come when you need it, and not on the first day.
:::

## Begin with one folder | start small | one folder until it hurts

This is a complete and respectable project:

```text
postbox/
  go.mod
  main.go
  bill.go
  bill_test.go
```

Several files, one package. Files cost nothing: all of them see each other's names. Give each file one topic, and let a long one stay long if the topic is one.

When is it time for a second package? When a part has a name of its own, can be explained in one sentence, and the rest needs only a few of its names. "Things that were left over" is no reason, so there is no package `utils`.

## Two folders with a meaning | cmd and internal | programs here, private packages there

As a server grows, the Go team's guide recommends this shape:

```text
postbox/
  go.mod
  cmd/
    postbox/main.go      a program: go build ./cmd/postbox
    cleanup/main.go      a second program
  internal/
    bill/bill.go         the rules about bills
    mail/mail.go         how a message leaves the house
```

`cmd` is only a habit. `internal` is a rule that the go tool enforces: packages below it can be imported only by code that lives somewhere inside the folder that holds `internal`.

```go test file=billing/internal/price/price.go quiet
package price

const Cents = 350
```

```go error="use of internal package" file=main.go with=billing/internal/price/price.go
package main

import (
	"fmt"

	"example.com/course/billing/internal/price"
)

func main() {
	fmt.Println(price.Cents)
}
```

So you can rename and rebuild everything in there. Nobody outside can depend on it. Without `internal`, every capital letter may become a promise to strangers.

## main puts the parts together | wiring | read settings, build parts, start

A part should not build the things it needs. It gets them handed in. Then you can see what it depends on, and a test can hand it [something else](@fakes).

```go test file=internal/bill/bill.go quiet hl=11-13
package bill

type Sender interface {
	Send(to, text string) error
}

type Service struct {
	mail Sender
}

func New(mail Sender) *Service {
	return &Service{mail: mail}
}

func (s *Service) Remind(name string) error {
	return s.mail.Send(name, "Your bill is open.")
}
```

```go test file=internal/mail/mail.go quiet
package mail

import "fmt"

// Printer writes messages to the terminal.
type Printer struct{ From string }

func (p Printer) Send(to, text string) error {
	_, err := fmt.Printf("%s -> %s: %s\n", p.From, to, text)
	return err
}
```

```go run file=cmd/postbox/main.go with=internal/bill/bill.go,internal/mail/mail.go hl=12,13
package main

import (
	"fmt"
	"os"

	"example.com/course/internal/bill"
	"example.com/course/internal/mail"
)

func main() {
	out := mail.Printer{From: "shop@example.com"}
	bills := bill.New(out)
	if err := bills.Remind("Asha"); err != nil {
		fmt.Fprintln(os.Stderr, "postbox:", err)
		os.Exit(1)
	}
}
```

`bill` does not import `mail`, and `mail` does not import `bill`. Only `main` knows both. This handing over is called **wiring**, and a few plain lines do it. Go forbids import cycles, so arrows that all point in one direction save you trouble later.

## Settings come from outside | environment | same program, other settings

Your laptop and the server need other addresses and passwords. If these stood in the code, each machine would need its own program, and the passwords would lie in your repository. So the program asks its **environment** when it starts:

```go run env="PORT=9000" type
type Config struct {
	Port int
	From string
}

func load(get func(string) string) (Config, error) {
	c := Config{Port: 8080, From: get("MAIL_FROM")}
	if p := get("PORT"); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil {
			return Config{}, fmt.Errorf("PORT: %w", err)
		}
		c.Port = n
	}
	if c.From == "" {
		return Config{}, errors.New("MAIL_FROM is missing")
	}
	return c, nil
}

fmt.Println(load(os.Getenv))

test := map[string]string{"MAIL_FROM": "a@example.com", "PORT": "9000"}
fmt.Println(load(func(k string) string { return test[k] }))
```

Read everything once, at the start, in one place, and stop with a clear message if something is missing. A program that dies at once is better than one that fails at three in the morning, when the setting is first used. `load` takes a function, so that a test needs no real environment.

::: trap Building the house for a hundred people
Some copy a large folder tree with `pkg`, `api`, `common`, `models` and eight more before the first line works. Go knows no official layout with these names, and empty rooms do not help you. Write the program in one folder. Move a part out when you feel the pain that a border would cure.
:::

::: predict Who may import it?
The package `example.com/shop/internal/bill` exists. Which of these may import it: `example.com/shop/cmd/web`, `example.com/shop/internal/mail`, `example.com/bank`?
---
The first two. Both lie below `example.com/shop`, the folder that holds `internal`. The bank is another module, and the go command refuses.
:::

::: exercise Give main less to do
This program can only be tested by starting it. Move the work into a function that gets everything handed in, so that `main` only passes things in.

```go plain
func main() {
	name := os.Getenv("NAME")
	fmt.Println("hello,", name)
}
```
---
```go run env="NAME=Asha"
func greet(w io.Writer, name string) error {
	_, err := fmt.Fprintln(w, "hello,", name)
	return err
}

if err := greet(os.Stdout, os.Getenv("NAME")); err != nil {
	os.Exit(1)
}
```

A test can now pass a `strings.Builder` and any name, and look at the text.
:::

::: quiz What should be in main?
- [ ] The business rules, because that is where the program begins
- [ ] Nothing, main has to be empty
- [x] Reading the settings, building the parts and starting them
---
`main` is the one place that knows everyone. Rules live in packages that know as little as possible about each other, and those can be tested.
:::
