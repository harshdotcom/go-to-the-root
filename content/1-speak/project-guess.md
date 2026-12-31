---
title: "Project: guess my number"
key: Guess
lead: Build a small game in four steps. The computer picks a number, and you try to find it. On the way you learn to separate thinking from talking, a habit that will still help you when you write servers.
hook: "Guessing a number is like opening a dictionary in the middle: each answer lets you throw half of the pages away."
roots: trust, change
links: "functions: one function thinks, the others talk; layers: a server is cut in the same way; testing: a function without input and output is the first thing to test; indexes: a database finds a row by halving too"
terms: "standard input = the stream of text that a program receives, normally from the keyboard; core = the part of a program that holds the rules and does no input or output; binary search = finding something in a sorted range by halving it again and again"
docs: "bufio.Scanner | https://pkg.go.dev/bufio#Scanner; Package math/rand/v2 | https://pkg.go.dev/math/rand/v2"
---
```scene alt="Mo hides a card with a question mark behind the back. Meera guesses 50. Mo answers: lower."
ground(204); const m=person(250,202,{who:'mo',look:'l',pose:'back',mood:'happy',say:'lower!',sx:250}); held(m,'37',{fill:'y',size:15,w:32,dx:6}); person(66,202,{who:'meera',look:'r',pose:'think',mood:'think',say:'50?',sx:66}); line(112,150,210,150); for (const [x,t] of [[112,'1'],[161,'50'],[210,'100']]) { line(x,144,x,156); text(x,174,t,{mono:true,size:13}); } path('M161 144H210V156H161Z',{fill:'r'})
```

::: why
A program that talks to a person has two very different parts. One part knows the **rules**: is 50 too high or too low? It gives the same answer to the same question, every time. The other part deals with the **world**: keyboards, screens, chance, and people who type "fifty". If both are mixed in one long function, you can only check the rules by playing the game. Keep them apart, and the rules can be checked in a moment.
:::

## Step 1: the rules alone | the core | same input, same answer, no printing

The heart of the game is one question. It takes two numbers and returns a text. It does not print, and it does not ask.

```go run type
func judge(secret, guess int) string {
	switch {
	case guess < secret:
		return "higher"
	case guess > secret:
		return "lower"
	default:
		return "correct"
	}
}

for _, guess := range []int{1, 50, 37, 100} {
	fmt.Println(guess, judge(37, guess))
}
```

You have checked all three answers without playing once. Do this whenever you can: try the rules with a few values before you build around them.

## Step 2: read what a person types | read and check | a typed line is text until you check it

`os.Stdin` is the text that comes from the keyboard. A `bufio.Scanner` cuts it into lines. `Scan` waits for the next line and says `true`, or `false` when no more will come. `Text` gives you the line.

```go run stdin="12\nfifty\n250"
func parseGuess(line string) (int, error) {
	n, err := strconv.Atoi(strings.TrimSpace(line))
	if err != nil {
		return 0, errors.New("please type a whole number")
	}
	if n < 1 || n > 100 {
		return 0, errors.New("the number is between 1 and 100")
	}
	return n, nil
}

in := bufio.NewScanner(os.Stdin)
for in.Scan() {
	n, err := parseGuess(in.Text())
	fmt.Println(n, err)
}
```

What a person types is always text, and it can be anything. `parseGuess` turns it into something the rules can trust, or into an error with a message that helps.

## Step 3: put it together | the game loop | read, check, judge, answer, repeat

```go run type file=main.go stdin="50\nten\n25\n37"
package main

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

func judge(secret, guess int) string {
	switch {
	case guess < secret:
		return "higher"
	case guess > secret:
		return "lower"
	default:
		return "correct"
	}
}

func parseGuess(line string) (int, error) {
	n, err := strconv.Atoi(strings.TrimSpace(line))
	if err != nil {
		return 0, errors.New("please type a whole number")
	}
	if n < 1 || n > 100 {
		return 0, errors.New("the number is between 1 and 100")
	}
	return n, nil
}

func main() {
	secret := 37
	fmt.Println("I have a number between 1 and 100.")
	in := bufio.NewScanner(os.Stdin)
	tries := 1
	for in.Scan() {
		guess, err := parseGuess(in.Text())
		if err != nil {
			fmt.Println(err)
			continue
		}
		answer := judge(secret, guess)
		fmt.Println(answer)
		if answer == "correct" {
			fmt.Println("You needed", tries, "tries.")
			return
		}
		tries++
	}
}
```

Look at the shape of the loop: read, check, judge, answer. A wrong input is not a try, so `continue` skips the counting. Later, a web server will do the same four things with every request.

## Step 4: let chance choose | a random secret | fixed while you build, random at the end

While you were building, the secret was 37 every time. That is why you could check the answers. Now replace one line. `rand.IntN(100)` gives a number from 0 to 99, so add 1:

```go run vary
for range 5 {
	fmt.Print(rand.IntN(100)+1, " ")
}
fmt.Println()
```

In your file, import `"math/rand/v2"`, and write `secret := rand.IntN(100) + 1`. Then type `go run .` and play. These numbers are good enough for a game. For passwords and keys Go has another package, `crypto/rand`, whose numbers nobody can predict.

::: trap The input ends
If you test with a file instead of a keyboard, or press Ctrl+D (on Windows Ctrl+Z and Enter), there are no more lines. A loop written as `for { in.Scan() ... }` would then run for ever and read an empty text each time. `for in.Scan()` ends, because it asks first.
:::

::: predict How many tries at most?
You always guess the middle of what is left. How many tries do you need, at most, to find a number between 1 and 100?
---
Seven. Each answer leaves at most half: 100, 50, 25, 12, 6, 3, 1. With 1000 numbers you need at most 10, and with a million at most 20. Halving is that strong, and a [database index](@indexes) lives on the same idea.
:::

::: exercise Let the computer guess
Now `judge` helps the other side. Write `find(secret int) int`, which guesses the middle each time and returns how many tries it took. Print the largest number of tries over all secrets from 1 to 100.
---
```go run
func judge(secret, guess int) string {
	switch {
	case guess < secret:
		return "higher"
	case guess > secret:
		return "lower"
	default:
		return "correct"
	}
}

func find(secret int) int {
	low, high := 1, 100
	for tries := 1; ; tries++ {
		guess := (low + high) / 2
		switch judge(secret, guess) {
		case "higher":
			low = guess + 1
		case "lower":
			high = guess - 1
		default:
			return tries
		}
	}
}

worst := 0
for i := range 100 {
	worst = max(worst, find(i+1))
}
fmt.Println("at most", worst, "tries")
```

This is **binary search**. The computer played a hundred games in a moment, because `judge` neither reads nor prints. `max` is built into Go.
:::

::: quiz Why does `judge` return a text and not print it?
- [x] So that a loop, a check or a server can use the same rules
- [ ] Because printing is slow
- [ ] Because a function may not print in Go
---
A function that prints can only be used where a person reads a screen. A function that returns its answer can be used by anyone, and you can compare the answer with what you expect.
:::
