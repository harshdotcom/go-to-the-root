---
title: "For: the only loop you need"
key: Loop
lead: Computers are good at doing the same thing many times. Go has one word for it, for, and it can count, wait for a condition, or walk through a list.
hook: "A loop is a run around a track: at the gate you answer the same question again, and you run another round only while the answer is yes."
roots: many, bytes
links: "slices: the lists that you walk through; closures: why a fresh variable in each round matters; iterators: how your own types can stand after range; n-plus-one: a loop with a database call inside is a classic slow page"
terms: "loop = a block that runs again and again; iteration = one round of a loop; range = the word that lets for walk over numbers, lists and texts; index = the position of an element, starting at 0; infinite loop = a loop whose condition never becomes false"
docs: "For statements | https://go.dev/ref/spec#For_statements; Go 1.22 release notes | https://go.dev/doc/go1.22"
---
```scene alt="Zoya runs around an oval track. At the gate a sign asks: i less than 3? The rounds are numbered 0, 1, 2."
path('M40 150C40 96 280 96 280 150S40 204 40 150Z',{fill:'s'}); path('M88 150C88 124 232 124 232 150S88 176 88 150Z',{fill:'p'}); person(82,186,{who:'zoya',look:'r',run:true,mood:'happy',k:.85}); sign(214,166,'i < 3 ?',{mono:true,size:16,h:54,fill:'y'}); for (const [i,x] of [[0,196],[1,226],[2,256]]) { ring(x,42,12,12,{fill:'w'}); text(x,47,String(i),{mono:true,size:15}); } text(150,47,'rounds',{size:15,c:'soft'}); text(160,220,'one more round?',{size:14,c:'soft'})
```

::: why
A list may have three entries today and three million tomorrow. You cannot write one line for each. What the processor offers is small: compare, and jump back to an earlier instruction. That is already enough. Jump back while the answer is "yes, there is more", and a few lines of code can handle any amount of work. A loop is this jump, written so that people can read it.
:::

## While the answer is yes | for condition | ask, run the block, ask again

```go run
water := 20
for water < 100 {
	water = water + 30
	fmt.Println("now", water)
}
fmt.Println("it boils")
```

The condition is checked **before** each round. When it is false, the program goes on after the closing brace. Inside the block something has to change, or the answer will be yes for ever.

The long form puts three parts in one line: what to do first, the question, and what to do after each round.

```go run
for i := 10; i > 0; i = i - 4 {
	fmt.Println(i)
}
```

And `for {` without any question runs until something stops it. Servers do that: they wait for the next request again and again.

## Count with range | range n | n rounds, from 0 to n-1

To repeat something a certain number of times, use `range` with a number:

```go run type
for i := range 3 {
	fmt.Println("round", i)
}
```

It starts at **0** and stops before 3. That gives three rounds, and it fits the way Go counts positions in strings and lists. If you do not need the number, write `for range 3 {`. (`range` with a number came with Go 1.22. In older code you will see `for i := 0; i < 3; i++`, which does the same.)

::: watch A sum grows
```go run
sum := 0
for i := range 4 {
	sum = sum + i
}
fmt.Println(sum)
```
@ 1 | sum | Before the loop.
@ 3 | i, sum | First round: `i` is 0.
@ 3 | i, sum | Second round.
@ 3 | i, sum | Third round.
@ 3 | i, sum | Fourth and last round: `i` is 3.
@ 5 | sum | 0 + 1 + 2 + 3.
:::

## Walk through a list | range list | gives the place and a copy of the value

`[]int{40, 60, 25}` is a list of three numbers. It is called a slice, and it has [a lesson of its own](@slices). `range` gives you two things in each round: the position, called the **index**, and the value.

```go run type
prices := []int{40, 60, 25}
total := 0
for i, price := range prices {
	fmt.Println(i, price)
	total += price
}
fmt.Println("total:", total)
```

`total += price` is short for `total = total + price`. If you need only the values, put `_` in the place of the index: `for _, price := range prices`. The `_` means "I do not want this one". If you need only the index, leave the second name out.

A string can be walked through too. `range` reads the UTF-8 for you and gives one [rune](@strings) per round:

```go run
for i, r := range "né!" {
	fmt.Println(i, string(r))
}
```

Look at the numbers on the left: 0, 1, 3. The index counts bytes, and é takes two of them.

## Stop, or skip one | break and continue | break ends the loop, continue the round

```go run
for n := range 100 {
	if n%2 == 1 {
		continue
	}
	if n > 6 {
		break
	}
	fmt.Println(n)
}
```

`continue` ends this round and goes to the next. `break` leaves the loop. Of a hundred possible rounds, only the first nine were started.

::: trap Changing the copy
You want to add 10 to every price:

```go run
prices := []int{40, 60, 25}
for _, price := range prices {
	price += 10
}
fmt.Println(prices)
```

Nothing happened to the list. `price` is a variable of its own, and each round copies one value into it. To change the list, write to the place in the list:

```go run
prices := []int{40, 60, 25}
for i := range prices {
	prices[i] += 10
}
fmt.Println(prices)
```
:::

::: note Each round has fresh variables
Since Go 1.22, `i` and `price` are **new** variables in each round, not one variable that changes. In most loops you cannot see the difference. In [closures](@closures) you can.
:::

::: predict How many lines?
```go run
for i := range 3 {
	for j := range i {
		fmt.Println(i, j)
	}
}
```
---
Three lines. The inner loop runs `i` times: not at all when `i` is 0, once when it is 1, twice when it is 2. That makes 0 + 1 + 2 = 3.
:::

::: exercise The largest price
Find the largest number in `[]int{40, 95, 25, 60}` with a loop.
---
```go run
prices := []int{40, 95, 25, 60}
largest := prices[0]
for _, price := range prices {
	if price > largest {
		largest = price
	}
}
fmt.Println(largest)
```

Start with the first price, not with 0. If all numbers were negative, 0 would be a wrong answer.
:::

::: quiz What are the values of `i` in `for i := range 3`?
- [x] 0, 1, 2
- [ ] 1, 2, 3
- [ ] 0, 1, 2, 3
---
Go starts at 0 and stops before the number you give. Three rounds, and the last value is 2.
:::
