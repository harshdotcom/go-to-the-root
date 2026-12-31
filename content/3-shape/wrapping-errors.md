---
title: "Wrapping: an error inside an error"
key: Wrapping
lead: Every step on the way up can put the error into a new envelope with a few words on it. The first letter stays inside, and code can still ask for it.
hook: "Each office puts the letter into a new envelope and writes on the front. Open them all, and the first letter is still there."
roots: failure, change
links: "errors: where the words on the envelopes come from; status-codes: a server looks inside an error to choose between 404 and 500; go-and-sql: sql.ErrNoRows is a sentinel; retries: only some errors are worth another try"
terms: "wrapping = putting an error inside a new one so that it can be found again; sentinel error = one fixed error value that callers compare with, such as io.EOF; error type = a type of your own with an Error method, whose fields hold details; error tree = an error together with all the errors wrapped inside it"
docs: "Package errors | https://pkg.go.dev/errors; Working with errors in Go 1.13 | https://go.dev/blog/go1.13-errors"
---
```scene alt="Meera looks through a magnifying glass at a small envelope inside a bigger one inside a very big one. On the smallest stands not found."
ground(204); const env=(x,y,w,h,f)=>{box(x,y,w,h,'',{fill:f,r:4}); path(`M${x} ${y}L${x+w/2} ${y+Math.min(h*.36,26)}L${x+w} ${y}`)}; env(112,36,198,160,'w'); text(211,86,'show page',{size:15}); env(134,98,154,88,'s'); text(211,140,'load book',{size:14}); box(158,150,106,28,'not found',{fill:'y',size:14,mono:true}); person(56,202,{who:'meera',look:'r',mood:'think',hr:[98,140]}); glass(116,152,17)
```

::: why
An error is read by two readers. A person wants a sentence that tells the whole story. The program wants a fact: is this "not found", or is the database gone? If the only thing you have is a text, the program has to search in it, and that breaks as soon as someone improves the wording. So the first error must travel along unchanged, inside the longer story.
:::

## %w keeps the old error | %w | new words outside, old error inside

`fmt.Errorf` with `%w` makes a new error that holds the old one. The text looks the same as with `%v`, the difference is inside.

```go run type
first := errors.New("not found")
second := fmt.Errorf("load book 7: %w", first)
third := fmt.Errorf("show page: %w", second)

fmt.Println(third)
fmt.Println(errors.Unwrap(third) == second)
fmt.Println(errors.Is(third, first))
```

## Is it this one? | errors.Is | asks for one fixed value

A **sentinel** is one error value with a name, defined once for the package. `io.EOF` is one, and by habit your own begin with `Err`. `errors.Is` opens all the envelopes and says whether this value is in there.

```go run hl=9,16,27
package main

import (
	"errors"
	"fmt"
)

// ErrNotFound means that there is no book with this number.
var ErrNotFound = errors.New("not found")

var books = map[int]string{1: "Go"}

func load(id int) (string, error) {
	title, ok := books[id]
	if !ok {
		return "", fmt.Errorf("load book %d: %w", id, ErrNotFound)
	}
	return title, nil
}

func main() {
	for _, id := range []int{1, 7} {
		title, err := load(id)
		switch {
		case err == nil:
			fmt.Println("found", title)
		case errors.Is(err, ErrNotFound):
			fmt.Println("404, and that is normal:", err)
		default:
			fmt.Println("500, wake somebody up:", err)
		}
	}
}
```

## Which one, with its details | errors.AsType | finds a type and gives its fields

Sometimes a yes or no is too little. An error can be a type of your own, and its fields hold the details. `errors.AsType`, new in Go 1.26, looks for the first error of this type in the envelopes and hands it to you with its real type.

```go run hl=13-15
type RangeError struct {
	Field    string
	Min, Max int
}

func (e *RangeError) Error() string {
	return fmt.Sprintf("%s must be from %d to %d", e.Field, e.Min, e.Max)
}

err := fmt.Errorf("sign up: %w", &RangeError{"age", 18, 120})
fmt.Println(err)

if re, ok := errors.AsType[*RangeError](err); ok {
	fmt.Println("mark this field:", re.Field, "and suggest", re.Min)
}
```

The type in the brackets must be the one that you put in. Here that is `*RangeError`, with the star.

In older code you will see `errors.As`. It does the same with a variable that you prepare: `var re *RangeError`, then `errors.As(err, &re)`.

The standard library works like this too. `os.Open` returns an `*fs.PathError`, and inside it lies the reason:

```go run
_, err := os.Open("menu.txt")
if pe, ok := errors.AsType[*fs.PathError](err); ok {
	fmt.Println(pe.Op, "|", pe.Path, "|", pe.Err)
}
fmt.Println(errors.Is(err, fs.ErrNotExist))
```

## Wrapping is a promise | %w or %v | %w shows it to callers, %v hides it

What callers can find, they will build on. If your package wraps an error of the database, callers may ask for it, and then you cannot change the database without breaking them. So decide:

| You want to say | Use |
|---|---|
| "something failed", nobody needs to react to it | `fmt.Errorf` with `%v`, only text |
| "it was this one known case" | a sentinel, wrapped with `%w` |
| "it was this case, and here are the details" | an error type |

Sentinels and error types belong to the front of your [package](@packages). Have few, and write a comment above each that says when it comes.

::: trap Comparing with ==
```go run unsafe
err := fmt.Errorf("read page: %w", io.EOF)
fmt.Println(err == io.EOF)
fmt.Println(errors.Is(err, io.EOF))
```

`==` sees only the outer envelope. The code works until the day someone adds a few helpful words further down. Then the comparison is false, and nothing tells you. Use `errors.Is`. And never search in the text of an error: `strings.Contains(err.Error(), "not found")` depends on wording that nobody promised.
:::

::: deep Two errors at once
Sometimes two things fail, for example the work and the closing of the file. `errors.Join` puts several errors into one, and leaves out those that are nil. So the inside of an error can branch like a tree, and `errors.Is` looks through all of it.

```go run
err := errors.Join(errors.New("write failed"), nil, io.ErrShortWrite)
fmt.Println(err)
fmt.Println(errors.Is(err, io.ErrShortWrite))
fmt.Println(errors.Join(nil, nil) == nil)
```
:::

::: predict One letter apart
```go run
base := errors.New("no space")
a := fmt.Errorf("save: %w", base)
b := fmt.Errorf("save: %v", base)
fmt.Println(a.Error() == b.Error())
fmt.Println(errors.Is(a, base), errors.Is(b, base))
```
---
For a person both are the same sentence. For the program, only `a` still has the old error inside. `%v` wrote its text down and forgot it.
:::

::: exercise A type that wraps
Write a type `StepError` with the fields `Step string` and `Err error`. Its message is `step name: cause`. Give it a method `Unwrap() error`, so that `errors.Is` can see through it.
---
```go run
type StepError struct {
	Step string
	Err  error
}

func (e *StepError) Error() string { return "step " + e.Step + ": " + e.Err.Error() }

func (e *StepError) Unwrap() error { return e.Err }

err := fmt.Errorf("backup: %w", &StepError{"copy", io.ErrUnexpectedEOF})
fmt.Println(err)
fmt.Println(errors.Is(err, io.ErrUnexpectedEOF))
if se, ok := errors.AsType[*StepError](err); ok {
	fmt.Println("try again from:", se.Step)
}
```

`Unwrap` is all that `errors.Is` and `errors.AsType` need. The errors of `fmt.Errorf` with `%w` have the same method.
:::

::: quiz A caller must find out whether a book does not exist or the disk is broken. What do you offer?
- [x] An exported `ErrNotFound`, wrapped with `%w`
- [ ] A clear message that begins with "not found"
- [ ] An empty title for books that do not exist
---
A message is for people and may change. An empty title could also be a real, badly filled record. A named value can be asked for with `errors.Is`, however many words are around it.
:::
