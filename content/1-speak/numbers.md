---
title: "Numbers: a fixed number of bytes"
key: Number
lead: A number in your program lives in a fixed number of bytes. That is why it has a largest value, why it can jump to the other end, and why 0.1 is not quite 0.1.
hook: "A number type is a counter with a fixed number of wheels: when all the wheels are full, the next step starts again at the other end."
roots: bytes
links: "variables: the place that has this fixed size; constants: pure numbers have no size until you use them; time: a time span is an int64 that counts nanoseconds; validation: numbers from outside have to be checked before you calculate with them"
terms: "bit = the smallest unit of storage, 0 or 1; byte = 8 bits, which can hold 256 different values; overflow = a result that does not fit into its type; integer = a whole number; float = a number with a decimal point, stored with limited accuracy; conversion = making a value of another type, written like float64(x)"
docs: "Numeric types | https://go.dev/ref/spec#Numeric_types; What every computer scientist should know about floating-point arithmetic, David Goldberg | https://docs.oracle.com/cd/E19957-01/806-3568/ncg_goldberg.html"
---
```scene alt="A counter with three wheels shows 999. One step later it shows 000. Om looks up at it, surprised."
ground(204); cells(20,66,['9','9','9'],{cw:34,h:46,size:24}); arrow([128,89],[186,89],{label:'+ 1',size:16}); cells(196,66,[['0','y'],['0','y'],['0','y']],{cw:34,h:46,size:24}); person(160,202,{who:'om',look:'r',mood:'oh',pose:'up'}); text(71,134,'all wheels full',{size:14,c:'soft'}); text(247,134,'starts again',{size:14,c:'soft'})
```

::: why
Memory is made of bytes, and one byte has 8 switches, called **bits**. Each bit is 0 or 1, so 8 bits can stand in 2 x 2 x 2 x 2 x 2 x 2 x 2 x 2 = 256 different ways. That is all a byte can tell apart. Give a number more bytes, and it can grow larger, but there is always an end. There are infinitely many numbers and only so many ways to set the bits, so every number type has to leave some out.
:::

## The size is in the name | int8 to int64 | n bits hold 2 to the n values

| type | bytes | smallest | largest |
|---|---|---|---|
| `int8` | 1 | -128 | 127 |
| `uint8`, also called `byte` | 1 | 0 | 255 |
| `int32` | 4 | about -2.1 billion | about 2.1 billion |
| `int64` | 8 | about -9.2 quintillion | about 9.2 quintillion |

The number in the name counts the bits. A `u` in front means **unsigned**: no negative numbers, so more room above. There are also `int16`, `uint16`, `uint32` and `uint64`.

Plain `int` has 64 bits on a 64-bit machine, and 32 bits on a 32-bit machine. Use `int` for counting things. Choose another size only when you have a reason, like a file format or a very long list.

```go run
fmt.Println(math.MaxInt8, math.MaxInt32)
fmt.Println(math.MaxInt64)
```

## Past the end, it wraps | overflow | after the largest comes the smallest

```go run type
var seats int8 = 127
seats = seats + 1
fmt.Println(seats)

var stock uint8 = 0
stock = stock - 1
fmt.Println(stock)
```

No message, no stop. The result did not fit, so it came out at the other end. This is an **overflow**.

```scene w=640 h=130 alt="A line of numbers from minus 128 to 127. An arrow leaves the right end and comes back in at the left end." cap="The numbers of an int8. One step too far to the right brings you to the far left."
cells(60,58,[['-128','r'],'-127','...','-1','0','1','...','126',['127','y']],{cw:58,h:36,size:15}); path('M588 76H612V24H28V76H52',{c:'r'}); path('M44 71L53 76L44 81',{c:'r'}); text(320,18,'+ 1',{size:16,c:'r'}); text(320,120,'256 values, and no room for one more',{size:14.5,c:'soft'})
```

When the number that you write down does not fit, the compiler does say so:

```go error="cannot use 200"
var seats int8 = 200
fmt.Println(seats)
```

With a 64-bit `int` you are far from the end in daily work. Be careful with small types, with `uint` (0 minus 1 is a huge number), and with numbers that strangers send you.

::: deep Why 127 + 1 is exactly -128
The processor adds the bits and knows nothing of plus and minus. In a signed type, the first bit counts as a negative value: in an `int8`, minus 128.

```go run
var a int8 = 127
b := a + 1
fmt.Printf("%08b\n", uint8(a))
fmt.Printf("%08b\n", uint8(b))
```

`%08b` prints eight bits. One more than 01111111 is 10000000, and that pattern means -128. This way of storing negative numbers is called **two's complement**.
:::

## Whole numbers divide into whole numbers | whole division | 7 / 2 is 3, and 7 % 2 is 1

```go run
fmt.Println(7/2, 7%2)
fmt.Println(-7/2, -7%2)
fmt.Println(7.0 / 2)
```

Two integers give an integer, and what comes after the point is cut off. `%` gives the rest. Seven sweets for two children: 3 each, 1 left.

Go never changes a type behind your back. If you want to mix, you say so with a **conversion**: the name of the type, and the value in brackets.

```go error="mismatched types"
sum := 7
weight := 0.5
fmt.Println(sum * weight)
```

```go run
sum := 7
people := 2
fmt.Println(float64(sum) / float64(people))
fmt.Println(int(2.9 * float64(people)))
```

`int(...)` does not round. It cuts off everything after the point: 5.8 becomes 5. To round, use `math.Round` first.

## Floats are close, not exact | floats | 0.1 has no exact place, so use cents

```go run
a, b := 0.1, 0.2
fmt.Println(a + b)
fmt.Println(a+b == 0.3)
```

A `float64` builds every number from halves, quarters, eighths and so on, with 53 binary digits. One tenth cannot be built that way, as one third cannot be written with a last digit in decimals. So Go stores the nearest number that it has. The difference is tiny, but `==` sees it.

For weights, distances and temperatures that is fine, because the measurement was never exact. Money is counted, not measured. So count it in the **smallest unit**, as an integer:

```go run
price := 1999 // 19.99, in cents
total := 3 * price
fmt.Printf("%d.%02d\n", total/100, total%100)
```

`%d` prints a whole number, and `%02d` prints at least two digits with a 0 in front.

::: trap One cent is missing
```go run
price := 19.99
cents := int(price * 100)
fmt.Println(cents)
```

`19.99 * 100` came out a tiny bit below 1999, and `int` cut off the rest. Do not start with a float when the thing is money.
:::

::: predict What is the average?
```go run
var a, b int8 = 100, 50
fmt.Println((a + b) / 2)
```
---
`a + b` is an `int8` as well, and 150 does not fit. It wraps to -106, and half of that is -53. The final answer would have fitted, but the step in between did not. Convert first: `(int(a) + int(b)) / 2`.
:::

::: exercise Hours and minutes
A film is 135 minutes long. Print the length as hours and minutes, like `2 h 15 min`.
---
```go run
minutes := 135
fmt.Println(minutes/60, "h", minutes%60, "min")
```

Division and rest belong together. You will use this pair for pages of a list, for time, and for seats in rows.
:::

::: quiz Why is money better stored as an integer number of cents?
- [ ] Because integers use less memory than floats
- [x] Because most decimal fractions have no exact float, and cents are counted exactly
- [ ] Because Go cannot print floats with two digits
---
An `int64` and a `float64` both take 8 bytes. The difference is that every whole number of cents (up to about 9.2 quintillion) has its own exact pattern of bits.
:::
