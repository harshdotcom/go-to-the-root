---
title: "JSON: data that travels as text"
key: JSON
lead: A struct is a pattern of bytes that only your program understands. To send it, you turn it into a text that everybody can read, and back. In Go the shape of your struct is the plan.
hook: "Furniture travels flat in a box. Labels on the parts say where each one belongs when it is put together again."
roots: bytes, trust
links: "structs: the fields decide what the text looks like; requests-responses: the same tags, in the body of a request; validation: well-formed JSON may still be nonsense; versioning: why ignoring unknown fields can be a good thing"
terms: "JSON = a text format for data, made of objects, arrays, strings, numbers, true, false and null; marshal = to turn a Go value into JSON; unmarshal = to turn JSON into a Go value; struct tag = a note behind a field that other code can read"
docs: "Package encoding/json | https://pkg.go.dev/encoding/json; Package encoding/json/v2 | https://pkg.go.dev/encoding/json/v2; RFC 8259: JSON | https://www.rfc-editor.org/rfc/rfc8259.html"
---
```scene alt="On the left a chair stands ready. In the middle its parts lie flat in a box with labels a, b and c. On the right the same chair stands again, and Zoya sits down beside it, happy."
ground(204); const ch=(x)=>{ path(`M${x} 122V204M${x} 162H${x+34}V204M${x} 122H${x+5}V162`,{fill:'y',sw:3}); path(`M${x} 160H${x+36}V167H${x}Z`,{fill:'y'}); }; ch(22); arrow([68,168],[96,168]); crate(110,150,78,54,'',{fill:'s'}); path('M117 158H149V175H117Z M117 181H149V198H117Z M157 158H181V198H157Z',{fill:'y'}); text(133,171,'a',{size:13,mono:true,free:true}); text(133,194,'b',{size:13,mono:true,free:true}); text(169,182,'c',{size:13,mono:true,free:true}); arrow([204,168],[228,168]); ch(238); person(294,202,{who:'zoya',look:'l',mood:'happy',pose:'point',hr:[262,140]}); text(38,110,'Go',{size:15}); text(149,132,'text',{size:15}); text(240,110,'Go',{size:15})
```

::: why
In memory a struct is a row of bytes, and what they mean is written only in your program's types. Another program, perhaps in another language on another machine, sees numbers without names. Before a value may travel, both sides have to agree on a form that carries its own names. JSON is such an agreement. It is plain text, so people can read it too, and nearly every language can.
:::

## Struct in, text out | struct tags | capital fields only, the tag names them

`json.Marshal` walks over the fields of your struct. The **struct tag** behind a field says which name it gets in the text.

```go run type
type Order struct {
	ID    int      `json:"id"`
	Buyer string   `json:"buyer"`
	Items []string `json:"items"`
	price int
}

o := Order{ID: 7, Buyer: "Asha", Items: []string{"tea"}, price: 90}
b, err := json.Marshal(o)
fmt.Println(string(b), err)
```

`price` is missing. A field with a small first letter is private to its package, and `encoding/json` is another package. That makes a good habit: whatever must not travel gets a small letter, or the tag `json:"-"`.

## Text in, struct out | Unmarshal | fills what matches, ignores the rest

```go run
type Order struct {
	ID    int    `json:"id"`
	Buyer string `json:"buyer"`
}

var o Order
err := json.Unmarshal([]byte(`{"id": 7, "colour": "red"}`), &o)
fmt.Printf("%+v %v\n", o, err)

err = json.Unmarshal([]byte(`{"id": "seven"}`), &o)
fmt.Println(err)

err = json.Unmarshal([]byte(`{"id": 7`), &o)
fmt.Println(err)
```

You hand over a **pointer**, because the function has to change your value. Two things pass in silence: the name `colour`, which your struct does not know, and the missing `buyer`, which keeps its [zero value](@zero-values). A wrong type or a broken text is an error. So "no error" means only "this was JSON of the right shape". Whether it makes sense, you have to check yourself.

## Missing, or zero? | omitzero, pointer | leave zeros out, or tell them apart

```go run
type User struct {
	Name  string    `json:"name"`
	Born  time.Time `json:"born,omitzero"`
	Score *int      `json:"score,omitzero"`
}

show := func(u User) {
	b, _ := json.Marshal(u)
	fmt.Println(string(b))
}
show(User{Name: "Asha"})
show(User{Name: "Ravi", Score: new(0)})
```

`omitzero` leaves a field out when it holds its zero value. For a score, 0 and "not played yet" are different things. A pointer can say both: `nil` is nothing, a pointer to 0 is a zero. `new(0)` makes such a pointer.

## The stricter second edition | json/v2 | since Go 1.27: same tags, fewer surprises

Go 1.27 brought a second package, `encoding/json/v2`. The first one will stay for good, and most code that you meet uses it. The documentation asks you to take v2 for **new** code. The calls look the same, but v2 does not guess:

```go run hl=5,15,21 vary
package main

import (
	"encoding/json"
	jsonv2 "encoding/json/v2"
	"fmt"
)

type Cart struct {
	Items []string `json:"items"`
}

func main() {
	a, _ := json.Marshal(Cart{})
	b, _ := jsonv2.Marshal(Cart{})
	fmt.Println(string(a), string(b))

	twice := []byte(`{"items": ["tea"], "items": []}`)
	var c Cart
	fmt.Println("v1:", json.Unmarshal(twice, &c), len(c.Items))
	fmt.Println("v2:", jsonv2.Unmarshal(twice, &c))

	strict := jsonv2.RejectUnknownMembers(true)
	extra := []byte(`{"itmes": ["tea"]}`)
	fmt.Println("v2:", jsonv2.Unmarshal(extra, &c, strict))
}
```

An empty list is `[]` and not `null`, which is what readers in other languages expect. The same name twice is an error: two programs that each take another one of the two are a hole that attackers use. Names must match exactly, also in capital letters. And with an option, v2 refuses names it does not know, such as the typing mistake `itmes`.

::: trap Large numbers through any
JSON has one kind of number. If you unmarshal into `any`, Go has to choose a type, and it takes `float64`. Above 2 to the power of 53, not every whole number fits exactly:

```go run
text := []byte(`{"id": 9007199254740993}`)

var loose map[string]any
json.Unmarshal(text, &loose)
fmt.Printf("%.0f\n", loose["id"])

var exact struct {
	ID int64 `json:"id"`
}
json.Unmarshal(text, &exact)
fmt.Println(exact.ID)
```

The last digit changed without a word. Use a struct with an `int64`. If browsers read your data, send large ids as **strings**, because JavaScript's numbers have the same limit.
:::

::: predict What does this print?
```go run
type point struct {
	x, y int
}

b, err := json.Marshal(point{3, 4})
fmt.Println(string(b), err)
```
---
An empty object and no error. Both fields have small letters, so `encoding/json` does not see them. When your JSON is empty, look at the first letters. (v2 returns an error here.)
:::

::: exercise From one list to another
You get `[{"name":"tea","cents":350},{"name":"cup","cents":900}]`. Read it, add up the cents, and print `{"count":2,"cents":1250}`.
---
```go run
type Item struct {
	Name  string `json:"name"`
	Cents int    `json:"cents"`
}

type Sum struct {
	Count int `json:"count"`
	Cents int `json:"cents"`
}

text := `[{"name":"tea","cents":350},{"name":"cup","cents":900}]`
var items []Item
if err := json.Unmarshal([]byte(text), &items); err != nil {
	fmt.Println(err)
	return
}
sum := Sum{Count: len(items)}
for _, it := range items {
	sum.Cents += it.Cents
}
b, _ := json.Marshal(sum)
fmt.Println(string(b))
```

A JSON array becomes a slice. Money is kept in whole cents, so no rounding can creep in.
:::

::: quiz json.Unmarshal returned no error. What do you know about the value?
- [x] The text was JSON and its types fitted your struct
- [ ] All fields were present
- [ ] The values are sensible
---
Missing fields stay zero and unknown ones are dropped in silence. Whether an amount may be negative is a question for your own code.
:::
