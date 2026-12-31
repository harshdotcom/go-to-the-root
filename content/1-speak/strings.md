---
title: "Strings: text is bytes too"
key: String
lead: A string is a row of bytes that nobody can change. A letter may take one byte or up to four. Once you keep bytes and letters apart, text holds no more surprises.
hook: "A string is a printed strip of paper: you can read it, copy it and cut it, but to change a letter you print a new strip."
roots: bytes, change
links: "slices: a piece of a string is a window too; for-loops: range walks over a string letter by letter; streams: files and networks carry bytes, not letters; validation: how long is a name, in bytes or in letters?"
terms: "UTF-8 = the rule that writes every character as one to four bytes; Unicode = the world's list of characters, each with a number; rune = one Unicode number, Go's word for a character; string literal = a text written between quotes in the code"
docs: "Strings, bytes, runes and characters in Go | https://go.dev/blog/strings; UTF-8, RFC 3629 | https://www.rfc-editor.org/rfc/rfc3629.html; Package strings | https://pkg.go.dev/strings"
---
```scene alt="Zoya holds a paper strip with the word café. Below each letter are its bytes: c, a and f have one byte, and é has two."
ground(204); cells(14,92,['63','61','66',['c3','y'],['a9','y']],{cw:40,h:34,size:15}); for (const [x,t] of [[34,'c'],[74,'a'],[114,'f'],[174,'é']]) text(x,80,t,{size:24,mono:true}); path('M137 134V140H211V134',{c:'soft'}); text(174,158,'2 bytes',{size:15}); text(74,158,'1 byte each',{size:15}); person(262,202,{who:'zoya',look:'l',mood:'happy',hr:[217,110],say:'4 letters, 5 bytes',sx:228,sy:14})
```

::: why
Memory holds bytes, and a byte is only a number from 0 to 255. So text needs an agreement: which number stands for which letter? An early agreement, ASCII, knew about a hundred signs, enough for English. The world has many more than 256 letters, so one byte per letter is not enough, and four bytes for each would waste space in most texts. The answer is **UTF-8**: common signs take one byte, others take two, three or four. Go uses it too, even for your source code.
:::

## Bytes that nobody can change | read-only | to change a letter, make a new string

```go run type
s := "hello"
fmt.Println(len(s))
fmt.Println(s[0], s[1])
fmt.Println(s[1:4])
fmt.Println("J" + s[1:])
```

`len` counts **bytes**. `s[0]` is the first byte, and it prints as a number, because a byte is a number: 104 stands for h. Counting starts at 0. `s[1:4]` cuts out a piece: it starts at place 1 and stops before place 4. `+` joins two strings into a new one.

```go error="cannot assign to s[0]"
s := "hello"
s[0] = 'J'
fmt.Println(s)
```

Why this rule? Because a string value is small: it says where the bytes start and how many there are. Handing over a long text copies those two numbers and not the text. Many parts of a program can share the same bytes, and that is only safe because nobody can change them.

## One letter, one to four bytes | UTF-8 | len counts bytes, not letters

```go run
fmt.Println(len("cafe"), len("café"))
fmt.Println(len("₹"), len("न"), len("🙂"))
fmt.Printf("% x\n", "café")
```

`% x` prints each byte as a **hexadecimal** number: two digits, from 00 to ff. The plain letters a to z have the same single byte as in ASCII. The é takes two bytes, the sign for rupees three, the face four.

So never use `len` to answer "how many letters does this name have?"

## A rune is one character | rune | a number that stands for one sign

**Unicode** is a list of the characters of the world, and each has a number. Go calls such a number a **rune**. In single quotes you write a rune, in double quotes a string.

```go run
fmt.Println('A', 'é', '₹')
fmt.Println(string('₹'), string(rune(8377)))
fmt.Println(utf8.RuneCountInString("café"))
```

A rune is an integer (an `int32`), so it prints as a number. `string(...)` turns it into text again. Here is the whole way from letter to memory:

```scene w=640 h=130 alt="The rupee sign has the Unicode number 8377, which UTF-8 writes as the three bytes e2, 82, b9." cap="Unicode gives the number. UTF-8 says how to store it."
box(20,34,90,60,'₹',{size:32,mono:true,fill:'w'}); arrow([118,64],[216,64],{label:'Unicode',size:14.5}); box(224,34,110,60,'8377',{size:22,mono:true,fill:'y'}); arrow([342,64],[440,64],{label:'UTF-8',size:14.5}); cells(450,42,['e2','82','b9'],{cw:52,h:44,size:18}); text(65,118,'a sign',{size:14.5,c:'soft'}); text(279,118,'a rune',{size:14.5,c:'soft'}); text(528,118,'three bytes',{size:14.5,c:'soft'})
```

To walk through a text letter by letter, use a [loop with range](@for-loops). It reads the UTF-8 for you.

::: deep One sign on the screen can be more than one rune
In some scripts, and with some emoji, several runes together draw one sign. The word नमस्ते has 6 runes, but a reader sees fewer signs. The standard library counts bytes and runes, not signs on the screen.

```go run
word := "नमस्ते"
fmt.Println(len(word), utf8.RuneCountInString(word))
```
:::

## Build text without waste | strings.Builder | collect the pieces, join once

Each `+` makes a new string and copies both parts into it. For two or three parts that is fine. If you add a thousand pieces one by one, the first ones are copied again and again. A `strings.Builder` collects the pieces in one place and gives you the string at the end:

```go run
var b strings.Builder
b.WriteString("Tea: ")
b.WriteString("40")
b.WriteByte('\n')
b.WriteString("Coffee: 60")
fmt.Println(b.String())
```

The package `strings` has tools for most daily jobs. Each of them returns a new value and leaves the old one as it was:

```go run
line := "  Asha,Pune  "
line = strings.TrimSpace(line)
city := strings.TrimPrefix(line, "Asha,")
fmt.Println(line, "/", city)
fmt.Println(strings.ToUpper(city), strings.Contains(line, "Pune"))
```

::: trap Cutting a letter in half
```go run
name := "René"
fmt.Println(name[:4])
fmt.Println(len(name[:4]), utf8.ValidString(name[:4]))
```

You wanted four letters and got four bytes. The é needs two, and only the first of them is there, so the screen shows a sign for "broken". When a text has to be shortened, cut between runes: `string([]rune(name)[:3])` takes the first three.
:::

::: predict Did ToUpper work?
```go run
s := "go"
strings.ToUpper(s)
fmt.Println(s)
```
---
It worked, and nobody kept the result. A string cannot be changed, so `ToUpper` can only give back a new one. Write `s = strings.ToUpper(s)`.
:::

::: exercise Initials
The variables `first` and `last` hold a first name and a last name, both in plain English letters. Print the initials, like `A.K.`
---
```go run
first, last := "Asha", "Kulkarni"
fmt.Println(first[:1] + "." + last[:1] + ".")
```

This works because plain English letters take one byte each. For "Émile" you would need the first rune: `string([]rune(first)[:1])`.
:::

::: quiz What does `len("café")` return?
- [ ] 4, because the word has four letters
- [x] 5, because é is stored as two bytes
- [ ] 16, because each letter is a rune of 4 bytes
---
`len` looks at the bytes, and a string is stored as UTF-8. Use `utf8.RuneCountInString` when you want to count characters.
:::
