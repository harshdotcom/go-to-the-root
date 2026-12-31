---
title: "Validation: parse once at the gate"
key: Parse
lead: Input comes from strangers. Do not only look at it and nod. Turn it, at the border, into a type that cannot be wrong, and let the rest of your program work with that.
hook: "At the gate your ticket becomes a wristband. Inside, nobody checks the ticket again."
roots: trust, failure
links: "interfaces: a type is a promise that the compiler checks for you; json: what the decoder accepts without a word; error-answers: how to send the list of problems; injection: what happens when text from strangers is taken for code"
terms: "validation = checking that input makes sense before using it; parse = turn loose input into a value of a precise type, or fail; invariant = something that is always true for every value of a type"
docs: "http.MaxBytesReader | https://pkg.go.dev/net/http#MaxBytesReader; Decoder.DisallowUnknownFields | https://pkg.go.dev/encoding/json#Decoder.DisallowUnknownFields"
---
```scene alt="Kabir shows a paper ticket at a gate. Mo takes it. Behind the gate Asha walks freely, with a yellow band on her wrist."
ground(204); const k=person(46,202,{who:'kabir',look:'r',pose:'give'}); held(k,'ticket',{fill:'w',mono:false,size:13,h:22,dy:-2}); person(134,202,{who:'mo',look:'l',pose:'hold',mood:'think'}); line(176,92,176,204,{sw:3}); line(176,128,214,128,{sw:3,c:'r'}); const a=person(266,202,{who:'asha',look:'r',pose:'wave',mood:'happy'}); ring(a.hr[0]-3,a.hr[1]+8,6,3.4,{fill:'y'}); text(90,44,'one check',{size:14,c:'soft'}); text(252,44,'no more checks',{size:14,c:'soft'})
```

::: why
A program that receives bytes from the network knows nothing about them. They may come from your own app, from an old version of it, from a person with a script, or from someone who wants to see what breaks. Every function that receives such a value has the same doubt, so the same checks get written in ten places, and forgotten in the eleventh. It is better to doubt once, at the border, and to give the good values a type that remembers it.
:::

## Limits come first | limits | how big, before what

Before you ask whether the JSON is good, ask how much of it there is. Without a limit, one client can send ten gigabytes and your program will try to hold them.

```go run type
h := func(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 100)
	var in struct{ Name string }
	err := json.NewDecoder(r.Body).Decode(&in)
	if tooBig, ok := errors.AsType[*http.MaxBytesError](err); ok {
		http.Error(w, fmt.Sprint("at most ", tooBig.Limit, " bytes"), 413)
		return
	}
	if err != nil {
		http.Error(w, "this is not the JSON I expect", 400)
		return
	}
	fmt.Fprintln(w, "hello", in.Name)
}

long := strings.Repeat("x", 500)
bodies := []string{`{"name": "Asha"}`, `{"name":`, `{"name": "` + long}
for _, body := range bodies {
	w := httptest.NewRecorder()
	h(w, httptest.NewRequest("POST", "/", strings.NewReader(body)))
	fmt.Print(w.Code, " ", w.Body)
}
```

A hundred bytes is only for this example. Think about your largest honest request, and take a little more. The same goes for the length of a list, the length of a name and the size of a page.

## Parse, do not only check | parse | good input becomes a new type

A check that returns `true` is forgotten on the next line: the value is still a plain string. A **parser** gives back something new.

```go run type hl=1,3
type Email struct{ s string }

func ParseEmail(s string) (Email, error) {
	s = strings.ToLower(strings.TrimSpace(s))
	name, host, ok := strings.Cut(s, "@")
	if !ok || name == "" || !strings.Contains(host, ".") {
		return Email{}, errors.New("an email looks like name@example.com")
	}
	return Email{s}, nil
}

func (e Email) String() string { return e.s }

func sendWelcome(to Email) { fmt.Println("welcome mail to", to) }

if e, err := ParseEmail("  Asha@Example.com "); err == nil {
	sendWelcome(e)
}
_, err := ParseEmail("asha at home")
fmt.Println(err)
```

`sendWelcome` takes an `Email`, not a string. If this type lives in its own [package](@packages), the field `s` is out of reach, so everybody else has to go through `ParseEmail`. (An empty `Email{}` can still be made, so its zero value should mean "none".) The function does not have to check, and nobody can forget to. The compiler carries the wristband.

This check is loose on purpose. Whether an address really works, only a mail to it can tell.

## All problems at once | tell all | collect, then answer once

A form that shows one mistake, then the next, then the next, makes people leave. Go through all fields and collect.

```go run
type Order struct {
	Email string `json:"email"`
	Qty   int    `json:"qty"`
	Note  string `json:"note"`
}

type Wrong struct {
	Field string `json:"field"`
	Why   string `json:"why"`
}

func check(o Order) []Wrong {
	var bad []Wrong
	if !strings.Contains(o.Email, "@") {
		bad = append(bad, Wrong{"email", "needs an @"})
	}
	if o.Qty < 1 || o.Qty > 100 {
		bad = append(bad, Wrong{"qty", "from 1 to 100"})
	}
	if len(o.Note) > 500 {
		bad = append(bad, Wrong{"note", "at most 500 bytes"})
	}
	return bad
}

out, _ := json.Marshal(check(Order{Email: "asha", Qty: 500}))
fmt.Println(string(out))
```

Put this list into the [problem](@error-answers) as a field `errors`, with status 422. Name the field, and say what would be **right**, not only that it is wrong.

## Missing is not zero | missing | a pointer can say "not given"

```go run
type In struct {
	Qty *int `json:"qty"`
}

for _, body := range []string{`{"qty": 0}`, `{}`, `{"qtty": 5}`} {
	var in In
	d := json.NewDecoder(strings.NewReader(body))
	d.DisallowUnknownFields()
	err := d.Decode(&in)
	fmt.Println(body, "| given:", in.Qty != nil, "| error:", err)
}
```

With a plain `int`, the first two would look the same. `DisallowUnknownFields` catches the third, a spelling mistake that would otherwise be ignored in silence. It is strict: a newer client with one more field is refused too. That is right for some APIs and [wrong for others](@versioning).

::: trap A check in the browser is a kindness, not a guard
The form on the page says `max="100"`. Then someone writes to your server without the page:

```go run
func sell(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintln(w, "sold", r.FormValue("qty"), "books")
}

srv := httptest.NewServer(http.HandlerFunc(sell))
defer srv.Close()

resp, err := http.PostForm(srv.URL, url.Values{"qty": {"-3"}})
if err != nil {
	fmt.Println(err)
	return
}
defer resp.Body.Close()
io.Copy(os.Stdout, resp.Body)
```

Minus three books, so the shop pays the customer. Checks in the client save a round trip for honest people. Only checks on the server protect you.
:::

::: predict How many problems?
```go run
var in struct {
	Name string `json:"name"`
	Age  int    `json:"age"`
}
err := json.Unmarshal([]byte(`{"name": "Om", "age": "nine"}`), &in)
fmt.Println(err)
fmt.Println(in.Name)
```
---
Go reports that `age` holds a string, and it still filled in `name`. So after an error, never use the half-filled struct. Return at once.
:::

::: exercise A quantity that cannot be wrong
Write a type `Qty` and `ParseQty(s string) (Qty, error)` for text from an address such as `?qty=3`. It accepts whole numbers from 1 to 100. Test it with "3", "0", "many" and "101".
---
```go run
type Qty struct{ n int }

func ParseQty(s string) (Qty, error) {
	n, err := strconv.Atoi(s)
	if err != nil || n < 1 || n > 100 {
		return Qty{}, fmt.Errorf("qty %q: want a whole number, 1 to 100", s)
	}
	return Qty{n}, nil
}

for _, s := range []string{"3", "0", "many", "101"} {
	q, err := ParseQty(s)
	fmt.Println(q.n, err)
}
```

`%q` puts the strange input in quotes, so that a line break inside it cannot fake a second line in your log.
:::

::: quiz What does a parser give you that a function `isValid(s) bool` does not?
- [ ] It is faster, because the string is read only once
- [x] A new type, so the compiler knows that the check has happened
- [ ] It also protects against input that is too large
---
After `isValid`, the value is still a string like any other, and the next function has to trust or check again. A value of type `Email` could only come out of the parser.
:::
