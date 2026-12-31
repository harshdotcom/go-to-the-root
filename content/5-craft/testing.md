---
title: "Tests: a program that checks a program"
key: Test
lead: A test calls your function with an input you chose and complains if the answer is not the one you wrote down before. Go has everything for it built in.
hook: "Write the answer down first, then ask the machine. That order is the whole idea of a test."
roots: change
links: "errors: a test should also check the error that comes back; fuzzing: when you run out of examples of your own; project-shortener: the same table, pointed at a web handler; releases: tests decide whether a new version may go out"
terms: "test = a function that runs your code with a chosen input and reports a wrong result; table test = a test that walks over a list of cases; subtest = a named test inside a test, started with t.Run; coverage = the share of statements that ran during the tests"
docs: "Package testing | https://pkg.go.dev/testing; TableDrivenTests | https://go.dev/wiki/TableDrivenTests; The cover story | https://go.dev/blog/cover"
---
```scene alt="Kabir holds a sheet on which he wrote 300 beforehand. A machine called Postage takes in 500 and gives out 500. He sees that the two do not match."
ground(204); machine(156,120,86,54,'Postage',{size:14}); text(124,138,'500',{mono:true,size:13}); arrow([108,150],[140,150]); arrow([256,150],[274,150]); box(276,136,40,28,'500',{fill:'r',mono:true,size:14}); text(296,128,'got',{size:14}); line(176,174,176,204); line(222,174,222,204); person(48,202,{who:'kabir',look:'r',pose:'read',mood:'oh',say:'Not the same!'}); paper(56,120,46,48,'\n',{}); text(78,140,'want',{size:14}); text(78,158,'300',{mono:true,size:14})
```

::: why
You try a program by hand once, and it works. Next week somebody changes a line, perhaps you, and nobody tries everything again. A computer does not get bored: it can repeat all your checks in the time you need to read this sentence. So write each check down as a program. From then on, every change has to pass it.
:::

## A test is an ordinary function | TestXxx | call it, compare, complain

Here is a rule: a parcel up to and including 500 grams costs 300 cents, up to 2000 grams 500 cents, and anything heavier 900.

```go test file=shop.go quiet
package shop

// Postage returns the price in cents for a parcel of this weight.
func Postage(grams int) int {
	switch {
	case grams < 500:
		return 300
	case grams < 2000:
		return 500
	}
	return 900
}
```

The test goes into a file whose name ends in `_test.go`, beside the code. `go build` leaves such files out. `go test` runs every function in them that is called `Test...` and takes a `*testing.T`.

```go test with=shop.go file=first_test.go type
package shop

import "testing"

func TestPostage(t *testing.T) {
	got := Postage(200)
	want := 300
	if got != want {
		t.Errorf("Postage(200) = %d, want %d", got, want)
	}
}
```

There is no special language for checks. It is an `if` and a sentence. A test that says nothing has passed.

## One table, many cases | table test | one row per case, t.Run names it

One example proves little. Put the cases in a slice of structs, and look hardest at the **edges**, because that is where rules change.

```go test with=shop.go file=shop_test.go fails
package shop

import "testing"

func TestPostage(t *testing.T) {
	tests := []struct {
		name  string
		grams int
		want  int
	}{
		{"light", 200, 300},
		{"last light one", 500, 300},
		{"middle", 501, 500},
		{"last middle one", 2000, 500},
		{"heavy", 2001, 900},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Postage(tt.grams); got != tt.want {
				t.Errorf("Postage(%d) = %d, want %d",
					tt.grams, got, tt.want)
			}
		})
	}
}
```

The table found a real mistake: the code says `<` where the rule says "up to and including". `t.Run` makes each row a **subtest** with its own name, so you see which rows fail, and `go test -run 'TestPostage/heavy'` runs only one of them.

## Say what you got | got and want | input, result, expected: in the message

The person who reads a failed test may not know the code. Compare two messages for the same mistake:

```text
wrong result
Postage(500) = 500, want 300
```

The second one needs no debugger. Put the input, the result and the expected value into the sentence, in this order.

`t.Errorf` marks the test as failed and **goes on**, so one run shows you every wrong row. `t.Fatalf` stops this test at once. Use it when going on makes no sense, for example after a file could not be opened.

## Coverage points at the gaps | coverage | shows what never ran, not what is right

```sh run with=shop.go,first_test.go
$ go test -cover
$ go test -coverprofile=c.out >/dev/null
$ go tool cover -func=c.out
```

The test behind these numbers checks 200 grams only. Of the four statements in `Postage` it ran two. **Coverage** is good for finding code that no test has touched. It cannot say that the rest is right: a line that ran with one input may still be wrong for another, like the `<` above.

::: trap A test that cannot fail
Somebody runs the code, copies the result into `want`, and calls it a test. It now protects the mistake. Work out the expected value from the **rule**, not from the program. And see every new test fail once: break the code on purpose, watch the test complain, and repair it.
:::

::: predict How many lines does this test report?
```go test fails with=shop.go
func TestMany(t *testing.T) {
	if Postage(500) != 300 {
		t.Error("first")
	}
	if Postage(2000) != 500 {
		t.Fatal("second")
	}
	t.Error("third")
}
```
---
Two. `t.Error` reports and goes on. `t.Fatal` reports and stops the test function, so "third" is never reached.
:::

::: exercise Test a rule of your own
Write `Leap(year int) bool`: every fourth year is a leap year, except years that divide by 100, unless they also divide by 400. Test it with a table that covers each part of the rule.
---
```go test file=leap.go quiet
package cal

func Leap(year int) bool {
	return year%4 == 0 && (year%100 != 0 || year%400 == 0)
}
```

```go test with=leap.go args="-v"
func TestLeap(t *testing.T) {
	tests := map[int]bool{2027: false, 2028: true, 2100: false, 2000: true}
	for year, want := range tests {
		if got := Leap(year); got != want {
			t.Errorf("Leap(%d) = %v, want %v", year, got, want)
		}
	}
}
```

Four rows, one for each part of the sentence. When a case needs no name of its own, a map is a short table.
:::

::: quiz Your tests reach 100 percent coverage. What do you know?
- [ ] The code has no mistakes left
- [x] Every statement ran at least once during the tests
- [ ] Every possible input was tried
---
Coverage counts statements that ran. Whether the results were compared with the right answers, and for enough inputs, is up to you.
:::
