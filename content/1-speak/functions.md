---
title: "Functions: name an action"
key: Function
lead: A function gives a name to a few instructions. Values go in, results come out. In Go a function can return more than one result, and that is how it says that something went wrong.
hook: "A function is a machine with a way in and a way out: to use it, you need to know what goes in and what comes out, not the wheels inside."
roots: change, failure
links: "errors: the whole story of the second result; value-or-pointer: when a copy is not what you want; closures: a function can be a value too; http-client: a call to another machine also looks like a function, but it can fail in more ways"
terms: "parameter = a variable that receives a value when the function is called; argument = the value that you hand over in a call; return value = what a function gives back; call = to use a function, written name(...); nil = no value, for an error it means that nothing went wrong"
docs: "Multiple return values in Effective Go | https://go.dev/doc/effective_go#multiple-returns; When are parameters passed by value? | https://go.dev/doc/faq#pass_by_value; strconv.Atoi | https://pkg.go.dev/strconv#Atoi"
---
```scene alt="Dev puts the numbers 40 and 3 into a machine called total. The number 120 comes out on the other side."
ground(204); const d=person(40,202,{who:'dev',look:'r',pose:'give',mood:'happy'}); const m=machine(136,96,90,66,'total',{fill:'y',size:19}); line(148,162,148,203); line(214,162,214,203); cells(66,64,['40','3'],{cw:32,h:28,size:15}); arrow([100,96],[122,118]); arrow([240,129],[262,129]); box(266,112,48,34,'120',{mono:true,fill:'g',size:16}); text(98,54,'in',{size:15,c:'soft'}); text(290,102,'out',{size:15,c:'soft'})
```

::: why
A person can keep only a few things in mind at once. A program of a thousand lines cannot be understood as a thousand lines. It has to be cut into parts that you can trust without looking inside. When you write `strings.ToUpper(name)`, you do not think about bytes. A name, a clear way in and a clear way out: that is what lets a program grow. And when a rule changes, there is one place to change it.
:::

## A name, a way in, a way out | func | name, parameters, result type

```go run type
func total(price int, count int) int {
	return price * count
}

fmt.Println(total(40, 3))
fmt.Println(total(25, 2) + total(10, 1))
```

Read the first line from left to right: a function called `total` takes a `price` and a `count`, both `int`, and gives back an `int`. `price` and `count` are its **parameters**: variables that exist only inside. `return` ends the function and hands over the result.

A call like `total(40, 3)` stands for its result, so you can use it wherever a number fits. When neighbours have the same type, you may write it once: `func total(price, count int) int`.

(On this page, functions stand above the lines of `main`. In a file, their order does not matter.)

## The second result says if it worked | value, error | look at err before you use the value

Some questions have no answer. What number is `"12a"`? The function `strconv.Atoi` turns text into an `int`, and it returns **two** results: the number, and an error.

```go run type
n, err := strconv.Atoi("12")
fmt.Println(n, err)

n, err = strconv.Atoi("12a")
fmt.Println(n, err)
```

`nil` means "nothing here". An error that is `nil` means that nothing went wrong. So nearly every call that can fail is followed by the same question: `if err != nil`.

Your own functions can do it too:

```go run hl=3
func share(sweets, children int) (int, error) {
	if children == 0 {
		return 0, errors.New("no children to share with")
	}
	return sweets / children, nil
}

each, err := share(12, 0)
if err != nil {
	fmt.Println("problem:", err)
	return
}
fmt.Println("each gets", each)
```

`errors.New` makes an error with your text. The error is an ordinary value that comes back through the front door, where the reader can see it. In [errors](@errors) you will do much more with it.

If you want the number, Go makes you say what happens to the error:

```go error="assignment mismatch"
n := strconv.Atoi("12")
fmt.Println(n)
```

## A function works on copies | call by value | the caller keeps the original

::: watch Raise the price?
```go run
func raise(price int) int {
	price = price + 10
	return price
}

tea := 40
after := raise(tea)
fmt.Println(tea, after)
```
@ 6 | tea | The variable `tea` holds 40.
@ 2 | price | `raise` has its own variable `price`. It got a copy of 40 and now holds 50.
@ 7 | tea, after | The result came back. `tea` never changed.
:::

In every call, Go copies the arguments into the parameters. This makes functions safe to use: `raise(tea)` cannot change your variable behind your back. If you want the new price, take the result: `tea = raise(tea)`.

Sometimes a function should change the original. Then you hand over the [address](@pointers) of the value. That address is copied too, but it leads to the same place.

::: trap Throwing the error away
`_` tells Go that you do not want a result. With an error, that is dangerous:

```go run
age, _ := strconv.Atoi("4O")
fmt.Println("in ten years:", age+10)
```

Someone typed the letter O and not the digit 0. The number is worthless, the program was told so, and it went on with 0. Use `_` for an error only if you can say why it does not matter.
:::

::: predict What does this print?
```go run
func double(n int) {
	n = n * 2
}

x := 5
double(x)
fmt.Println(x)
```
---
`double` changed its own copy and then ended. Nothing came back, and `x` is still 5. A function like this needs a result: `func double(n int) int`.
:::

::: deep A function may call itself
Each call gets its own set of parameters, so a function can call itself with a smaller task. There must be a case that needs no further call.

```go run
func countdown(n int) string {
	if n == 0 {
		return "go!"
	}
	return fmt.Sprint(n, " ") + countdown(n-1)
}

fmt.Println(countdown(3))
```

This is called **recursion**. It fits things that contain smaller things of the same kind, like folders in folders.
:::

::: exercise A safe percentage
Write `percent(part, whole int) (int, error)`. It returns how many percent `part` is of `whole`, and an error if `whole` is not greater than 0. Try it with 30 of 120, and with 5 of 0.
---
```go run
func percent(part, whole int) (int, error) {
	if whole <= 0 {
		return 0, errors.New("whole must be greater than 0")
	}
	return part * 100 / whole, nil
}

fmt.Println(percent(30, 120))
fmt.Println(percent(5, 0))
```

Multiply first, then divide. `30 / 120 * 100` would be 0, because whole numbers divide into whole numbers.
:::

::: quiz What does it mean when `err` is `nil`?
- [ ] The function was not called
- [ ] The error has no text
- [x] Nothing went wrong, and you may use the other result
---
`nil` stands for "no value". No error value means no error.
:::
