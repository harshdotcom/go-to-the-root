---
title: "Fuzzing: let the computer look for the case you forgot"
key: Fuzz
lead: You test the inputs you can think of. Mistakes hide in the others. Fuzzing throws many thousands of odd inputs at your code and checks a rule that must hold for all of them.
hook: "A small child presses every button in every order, and finds in a minute what no engineer tried."
roots: trust, change
links: "strings: a string may hold any bytes, not only nice letters; validation: input from strangers is what fuzzing imitates; http-by-hand: code that reads bytes from outside is the best place to fuzz"
terms: "fuzzing = running code with many generated inputs to find one that breaks a rule; property = a rule that must hold for every input; seed = an input you give the fuzzer to start from; round trip = there and back again, to the same value"
docs: "Go Fuzzing | https://go.dev/doc/security/fuzz/; Package testing | https://pkg.go.dev/testing"
---
```scene alt="Om, a small child, presses all the buttons of a vending machine at once. The machine sparks. Dev, who built it, is surprised."
ground(204); box(150,74,86,130,'',{fill:'b'}); box(160,84,42,60,'',{fill:'w'}); for(const [a,b] of [[214,90],[226,90],[214,104],[226,104],[214,118],[226,118],[214,132],[226,132]]) ring(a,b,4,4,{fill:'y'}); box(160,166,66,20,'',{fill:'k'}); ring(172,100,6,6,{fill:'r'}); ring(190,100,6,6,{fill:'g'}); ring(172,126,6,6,{fill:'y'}); ring(190,126,6,6,{fill:'s'}); spark(164,66,12); spark(192,56,14); const o=person(264,202,{who:'om',look:'l',mood:'happy',pose:'up',hr:[234,120],hl:[234,136]}); person(62,202,{who:'dev',look:'r',mood:'oh',pose:'shrug',say:'Who would\ndo that?'})
```

::: why
A function that takes a short text can be given more inputs than anyone could ever write into a table. You pick five, and you pick them with the same head that wrote the code. So the case you did not think of while writing is missing from the tests as well. Somebody without your ideas has to choose the inputs. A computer has no ideas at all, and it is fast.
:::

## A rule in place of examples | a property | true for every input

If the inputs are random, you cannot write down the right answers. But you can often write down a **property**, a rule that holds whatever the input is. The most useful one is the **round trip**: pack something, unpack it, and the same thing must come out.

Here two texts are stored in one line with a comma between them. A comma inside a text gets a `\` in front, so that nobody takes it for the border.

```go test file=pair.go quiet
package pair

import "strings"

// Join puts two texts into one line.
func Join(a, b string) string {
	esc := func(s string) string {
		return strings.ReplaceAll(s, ",", `\,`)
	}
	return esc(a) + "," + esc(b)
}

// Split takes them out again.
func Split(line string) (a, b string) {
	plain := func(s string) string {
		return strings.ReplaceAll(s, `\,`, ",")
	}
	for i := range len(line) {
		if line[i] == ',' && (i == 0 || line[i-1] != '\\') {
			return plain(line[:i]), plain(line[i+1:])
		}
	}
	return plain(line), ""
}
```

Careful tests with examples are happy, also with a comma inside:

```go test with=pair.go type
func TestPair(t *testing.T) {
	for _, p := range [][2]string{
		{"Asha", "Pune"}, {"", ""}, {"Rao, Asha", "1,5 km"}, {"ü", "😀"},
	} {
		if a, b := Split(Join(p[0], p[1])); a != p[0] || b != p[1] {
			t.Errorf("%q came back as %q, %q", p, a, b)
		}
	}
}
```

Do you see a mistake? Most readers do not.

## Let it run | go test -fuzz | seeds, then thousands of odd changes

A fuzz test begins with `Fuzz` and takes a `*testing.F`. `f.Add` gives a few **seeds**. The function in `f.Fuzz` gets inputs of the same types and checks the property.

```go test file=pair_test.go with=pair.go quiet
package pair

import "testing"

func FuzzPair(f *testing.F) {
	f.Add("Asha", "Pune")
	f.Add("Rao, Asha", "1,5 km")
	f.Fuzz(func(t *testing.T, a, b string) {
		line := Join(a, b)
		if x, y := Split(line); x != a || y != b {
			t.Errorf("%q, %q became %s and came back as %q, %q",
				a, b, line, x, y)
		}
	})
}
```

```sh run with=pair.go,pair_test.go vary
$ go test
$ go test -fuzz=FuzzPair -fuzztime=20s
$ cat testdata/fuzz/FuzzPair/*
```

A plain `go test` runs only the seeds, and all is well. With `-fuzz`, Go changes the seeds again and again, and keeps the changed inputs that reach new parts of your code. In this run it needed less than a second to find an input that breaks the promise, and then made it as short as it could.

The culprit is a text that **ends with a backslash**. Its last `\` lands in front of the border comma, and `Split` takes the border for a comma that belongs to the text.

## Keep what it found | a new seed | the failing input becomes a test

The failing input is now a file in `testdata/fuzz/FuzzPair`. From this moment every ordinary `go test` runs it too. Commit it together with the repair, and this mistake can never come back unseen.

The repair: `\` itself needs a `\` in front as well.

```go test file=fixed.go quiet hl=5,16
package pair

import "strings"

var esc = strings.NewReplacer(`\`, `\\`, `,`, `\,`)

func Join(a, b string) string {
	return esc.Replace(a) + "," + esc.Replace(b)
}

func Split(line string) (a, b string) {
	var parts [2]strings.Builder
	n := 0
	for i := 0; i < len(line); i++ {
		c := line[i]
		if c == '\\' && i+1 < len(line) {
			i++
			c = line[i]
		} else if c == ',' && n == 0 {
			n = 1
			continue
		}
		parts[n].WriteByte(c)
	}
	return parts[0].String(), parts[1].String()
}
```

```sh run with=fixed.go,pair_test.go vary
$ go test -fuzz=FuzzPair -fuzztime=4s
```

This proves nothing for all time. It says: in so many tries, no input broke the rule. Without `-fuzztime` it would go on until you stop it.

::: idea Other properties worth trying
The code never panics. A sorted list has the same elements as before. A fast version gives the same answer as a slow and plain one. The result is never longer than the input.
:::

::: trap Writing the answer with the same code
A property must not repeat the function. `if Total(x) != Total(x)` is always fine and checks nothing. Compare with the way back, with a second plain version, or with a fact about the result.
:::

::: predict Is this a good property for a function that sorts?
"After sorting, every element is less than or equal to the next one." Would the fuzzer find a `Sort` that returns an empty slice?
---
No. In an empty slice every element is in order. You need the second half too: the result holds the same elements as the input, each as often as before. One rule is often not enough, so ask what a lazy wrong version could get away with.
:::

::: exercise A property without a way back
Write a fuzz target for `Shorten(s string, n int) string`, which cuts a text to at most `n` bytes. Which two rules hold for every input? Try to run it with the seeds only.
---
```go test
func Shorten(s string, n int) string {
	if n < 0 {
		n = 0
	}
	return s[:min(n, len(s))]
}

func FuzzShorten(f *testing.F) {
	f.Add("hello", 2)
	f.Add("", 5)
	f.Add("hello", -1)
	f.Fuzz(func(t *testing.T, s string, n int) {
		got := Shorten(s, n)
		if len(got) > max(n, 0) {
			t.Errorf("Shorten(%q, %d) has %d bytes", s, n, len(got))
		}
		if !strings.HasPrefix(s, got) {
			t.Errorf("Shorten(%q, %d) = %q", s, n, got)
		}
	})
}
```

It is never too long, and it is always the beginning of the text. For real text you would add a third rule: a letter of several bytes is never cut in two. This version breaks that one, and a fuzzer would show you.
:::

::: quiz The fuzzer found a failing input and you repaired the code. What about the file in testdata?
- [x] Keep it: go test runs it from now on
- [ ] Delete it: the mistake is gone
- [ ] Rename it, or the next fuzz run stops at it
---
It is a test case that somebody else wrote for you. It runs in every `go test`, with or without `-fuzz`, and fails if the mistake ever returns.
:::
