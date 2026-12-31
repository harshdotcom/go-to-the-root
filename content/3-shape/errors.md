---
title: "Errors: values that say what went wrong"
key: Error
lead: In Go, a function that can fail returns an error next to its result. It is an ordinary value. You check it, add what you were doing, and hand it on or deal with it, once.
hook: "Sometimes a note comes on the tray in place of the dish. Read the note before you pick up the fork."
roots: failure
links: "interfaces: error is an interface with one method; wrapping-errors: how to look inside an error; error-answers: what a server tells its client when something failed; logging: the one place where an error is written down; if-switch: checks that leave the main path at the left edge"
terms: "error = the built-in interface with one method, Error() string; nil error = no error, all went well; context of an error = the words that say what you were trying to do; happy path = the way through a function when nothing fails"
docs: "Errors are values | https://go.dev/blog/errors-are-values; Code review comments: Handle errors | https://go.dev/wiki/CodeReviewComments#handle-errors"
---
```scene alt="Mo lifts the cover from a tray. There is no dish on it, only a note that says no fish. Kabir looks at it in surprise and holds a fork."
ground(204); person(72,202,{who:'mo',look:'r',mood:'sad',hr:[112,112]}); path('M112 66C112 36 178 36 178 66Z',{fill:'s'}); path('M145 44V38'); line(112,109,112,68,{c:'dim'}); path('M106 134H196L186 142H116Z',{fill:'s'}); paper(124,82,56,51,'no\nfish',{size:14,fill:'y'}); table(104,204,94,{h:62}); person(252,202,{who:'kabir',look:'l',mood:'oh',hr:[216,130]}); path('M216 128V100M210 100V92M216 100V92M222 100V92M210 100H222')
```

::: why
Parts fail. The file is not there, the network is slow, the user types "twelve". A program that asks something of the world has to expect two kinds of answers. If the bad one can be overlooked, it will be, and the program goes on with a value that means nothing. So the failure has to come back on the same way as the result, where the next line of code can see it.
:::

## An error is a value | an ordinary value | comes back last, nil means fine

`error` is an [interface](@interfaces) with one method: `Error() string`. A function that can fail returns one as its last result.

```go run type
func parseAge(text string) (int, error) {
	n, err := strconv.Atoi(text)
	if err != nil {
		return 0, err
	}
	if n < 0 || n > 150 {
		return 0, fmt.Errorf("age %d is not possible", n)
	}
	return n, nil
}

fmt.Println(parseAge("24"))
fmt.Println(parseAge("240"))
fmt.Println(parseAge("twelve"))
```

`errors.New("text")` makes an error with a fixed text. `fmt.Errorf` makes one with values in it. There is no hidden jump: an error goes only where a `return` sends it.

## Check it on the next line | if err != nil | trust the value only if err is nil

When `err` is not nil, the other result promises nothing, unless the documentation says so, as it does for [`Read`](@small-interfaces). So the check comes first, and the function leaves at once. The normal way through the code, the **happy path**, stays at the left edge, and you can read it from top to bottom.

::: watch The value and the note
```go run
n, err := strconv.Atoi("42")
fmt.Println(n, err)
n, err = strconv.Atoi("4O2")
if err != nil {
	fmt.Println("not a number:", err)
}
```
@ 1 | n, err | A result, and no note.
@ 3 | n, err | Someone typed the letter O. The value is 0, and that is not an answer.
@ 5 | n | We did not use `n`. We read the note.
:::

## Say what you were doing | add context | what I tried, then what came back

An error from deep inside knows its own trouble, and not why anyone asked. Each function adds one short piece on the way up.

```go run hl=4,12
func readMenu(day string) ([]byte, error) {
	data, err := os.ReadFile("menus/" + day + ".txt")
	if err != nil {
		return nil, fmt.Errorf("menu for %s: %w", day, err)
	}
	return data, nil
}

func printMenu(day string) error {
	menu, err := readMenu(day)
	if err != nil {
		return fmt.Errorf("print menu: %w", err)
	}
	fmt.Println(string(menu))
	return nil
}

fmt.Println(printMenu("monday"))
```

The message reads from the large task to the small cause. `%w` puts the old error inside the new one, and the [next lesson](@wrapping-errors) shows what that is good for.

Write these pieces small: no capital letter, no full stop at the end, no "failed to" or "error while". They are joined with others, and everyone who reads the line knows that something failed.

## Handle it once | handle once | return it or deal with it, not both

There are two things you can do with an error. You can **return** it, with your piece added. Or you can **deal with it**: try another way, use a default, tell the user, write it to the log. If you do both, the same trouble appears again and again.

```go run
func save() error { return errors.New("disk full") }

func update() error {
	if err := save(); err != nil {
		fmt.Println("log: could not save:", err)
		return err
	}
	return nil
}

if err := update(); err != nil {
	fmt.Println("log: could not update:", err)
}
```

One full disk, two lines in the log. With ten functions on the way, there would be ten. Let the pieces travel up, and write one line at the top, where somebody decides what happens next.

::: trap The error that nobody looked at
```go run unsafe
price, _ := strconv.Atoi("12O")
fmt.Println("you pay", price*3)
```

The `_` threw the note away, and the customer pays nothing. If an error truly does not matter, say why in a comment next to the `_`. That sentence is often harder to write than the check.
:::

::: predict Which error is printed?
```go run
func load() (int, error) { return 0, errors.New("no network") }

var err error
if n, err := load(); err == nil {
	fmt.Println("got", n)
}
fmt.Println(err)
```
---
`<nil>`. The `:=` in the `if` made a **new** `err` that lives only there. The outer one was never touched, so the trouble is lost. Check an error in the same block in which it was made, and this cannot happen.
:::

::: exercise A size like 3x40
Write `parseSize(s string) (w, h int, err error)` for texts like `"3x40"`. The caller should learn from the message which text was wrong and why. `strings.Cut(s, "x")` returns the part before, the part after, and whether there was an x. The results have names here: they are variables that start at zero, and `return` still says what goes back.
---
```go run
func parseSize(s string) (w, h int, err error) {
	a, b, found := strings.Cut(s, "x")
	if !found {
		return 0, 0, fmt.Errorf("size %q has no x", s)
	}
	if w, err = strconv.Atoi(a); err != nil {
		return 0, 0, fmt.Errorf("width in %q: %w", s, err)
	}
	if h, err = strconv.Atoi(b); err != nil {
		return 0, 0, fmt.Errorf("height in %q: %w", s, err)
	}
	return w, h, nil
}

fmt.Println(parseSize("3x40"))
fmt.Println(parseSize("340"))
fmt.Println(parseSize("3xforty"))
```

`%q` puts the text in quotes. That helps when it is empty or ends in a space.
:::

::: quiz A function in the middle of your program gets an error and cannot repair it. What should it do?
- [ ] Log it and return it, so that nothing gets lost
- [x] Add what it was doing and return it
- [ ] Return a default value, so that the caller can go on
---
The function knows what it was trying to do, so it adds that. Someone further up knows what the failure means for the user, and handles it there, once.
:::
