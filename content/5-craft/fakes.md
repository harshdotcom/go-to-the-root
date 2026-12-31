---
title: "Fakes: a small stand-in for the dangerous part"
key: Fake
lead: Some neighbours of your code are slow, cost money or cannot be undone. In a test you put a small stand-in in their place. Interfaces make that possible, and you can write the stand-in yourself.
hook: "A crash test uses a real car and a dummy driver: the part you want to know about is real, and the part you must not hurt is not."
roots: change, failure
links: "small-interfaces: one method is quickly faked; project-layout: a program that is handed its parts can be handed fakes; project-shortener: tests a web handler without a network; layers: why the business rules should not know the database"
terms: "fake = a small working stand-in that a test uses in place of the real thing; mock = a stand-in that checks which calls were made; dependency = something your code needs in order to do its job"
docs: "Go Code Review Comments: Interfaces | https://go.dev/wiki/CodeReviewComments#interfaces; testing.T.Cleanup | https://pkg.go.dev/testing#T.Cleanup"
---
```scene alt="A car hits a wall in a test hall. The car is real, the driver is a dummy with a test mark on its head. Meera writes down what happens."
ground(204); path('M296 86H310V204H296Z',{fill:'s'}); path('M132 172V150L158 146L172 118H224L242 146L278 152V180H132Z',{fill:'b'}); path('M178 126H218L230 146H168Z',{fill:'w'}); ring(170,182,14,14,{fill:'k'}); ring(246,182,14,14,{fill:'k'}); ring(170,182,5,5,{fill:'p'}); ring(246,182,5,5,{fill:'p'}); ring(200,122,14,14,{fill:'y'}); line(186,122,214,122); line(200,108,200,136); line(200,136,200,146); spark(288,156,13); text(200,96,'a dummy',{size:14}); text(210,64,'the car is real',{size:14,c:'soft'}); const p=person(48,202,{who:'meera',look:'r',pose:'read',mood:'think'}); paper(56,120,34,44,4)
```

::: why
Your code has to work together with things that a test must not touch: a shop's real customers, a bank, a machine in another country. They are far away, they fail when they like, and what they do cannot be taken back. Still you want to know today whether **your** part is right. So the border between your part and the neighbour must be a place where something else can be plugged in.
:::

## The border is an interface | a small border | ask only for what you use

This function reminds everyone who has not paid. It does not care **how** a message travels, so it asks for one method only.

```go test file=remind.go quiet hl=3,4,13
package remind

type Sender interface {
	Send(to, text string) error
}

type Bill struct {
	Name string
	Paid bool
}

// Remind writes to everyone with an open bill and counts the messages.
func Remind(s Sender, bills []Bill) (int, error) {
	sent := 0
	for _, b := range bills {
		if b.Paid {
			continue
		}
		if err := s.Send(b.Name, "Your bill is open."); err != nil {
			return sent, err
		}
		sent++
	}
	return sent, nil
}
```

The interface sits beside the function that **uses** it, as you saw with [small interfaces](@small-interfaces). The real mail program fits without knowing about it, and so does anything else with a `Send` method.

## A fake is a few lines | the fake | same method, works in memory

```go test with=remind.go type
type outbox struct {
	to []string
}

func (o *outbox) Send(to, text string) error {
	o.to = append(o.to, to)
	return nil
}

func TestRemind(t *testing.T) {
	box := &outbox{}
	bills := []Bill{{"Asha", false}, {"Ravi", true}, {"Zoya", false}}
	n, err := Remind(box, bills)
	if n != 2 || err != nil {
		t.Errorf("Remind = %d, %v, want 2, nil", n, err)
	}
	if want := []string{"Asha", "Zoya"}; !slices.Equal(box.to, want) {
		t.Errorf("wrote to %q, want %q", box.to, want)
	}
}
```

`outbox` really works: it takes messages and keeps them. It keeps them in a slice instead of sending them. After the call the test looks into the box.

## Fail on purpose | ask for failure | a fake breaks when you want it to

The real mail server fails perhaps once a month, at night. The fake fails exactly when you ask:

```go test with=remind.go
type broken struct {
	after int // how many messages still work
}

func (b *broken) Send(to, text string) error {
	if b.after == 0 {
		return errors.New("mail server is down")
	}
	b.after--
	return nil
}

func TestRemindStopsOnError(t *testing.T) {
	bills := []Bill{{Name: "Asha"}, {Name: "Ravi"}, {Name: "Zoya"}}
	n, err := Remind(&broken{after: 1}, bills)
	if n != 1 || err == nil {
		t.Errorf("Remind = %d, %v, want 1 and an error", n, err)
	}
}
```

This is the best reason for fakes. They let you walk through the paths that are rare in real life and matter most.

::: note Fake or mock?
A **mock** is a stand-in that checks the calls: "`Send` must be called twice, first with Asha". Libraries can write mocks for you. A test like that breaks when you change **how** the code works, even if the result stays right. A fake lets you check the **result**. Start with a fake. It is Go code that you can read, with no library to learn.
:::

## Leave nothing behind | t.Cleanup | set up and take down in one place

Some helpers open things. `t.Cleanup` takes a function that runs when the test and its subtests are over, also when they failed. The last one added runs first, like [defer](@defer).

```go test args="-v" hl=4
func openBox(t *testing.T, name string) {
	t.Helper()
	t.Log("open", name)
	t.Cleanup(func() { t.Log("close", name) })
}

func TestCleanup(t *testing.T) {
	openBox(t, "a")
	openBox(t, "b")
	t.Log("the test itself")
}
```

A `defer` inside `openBox` would close the box as soon as `openBox` returns, too early for the test. `t.Helper()` says "I am only a helper", so messages show the line that called it.

You need not write every stand-in. The standard library has `t.TempDir()` for a folder that is removed afterwards, and `net/http/httptest` for web servers and requests, which you meet in [the next branch](@project-shortener).

::: trap A fake that is kinder than the real thing
The fake says yes to everything, the tests are green, and the real service refuses names that are longer than 64 letters. A fake proves that your code is right **if** the neighbour behaves like the fake. Keep a few tests that talk to the real thing, and teach the fake each surprise that you meet.
:::

::: predict Does this compile?
`Remind` wants a `Sender`. The test hands it an `outbox` without the `&`:

```go error="method Send has pointer receiver"
type Sender interface{ Send(to string) }

type outbox struct{ to []string }

func (o *outbox) Send(to string) { o.to = append(o.to, to) }

var s Sender = outbox{}
s.Send("Asha")
```
---
No. `Send` has a pointer receiver, because it has to change the box. Only `*outbox` has the method, so write `&outbox{}`.
:::

::: exercise A fake that remembers more
Change the fake so that a test can check the text of each message as well. Which type will you collect?
---
```go test with=remind.go
type message struct{ to, text string }

type outbox struct{ got []message }

func (o *outbox) Send(to, text string) error {
	o.got = append(o.got, message{to, text})
	return nil
}

func TestText(t *testing.T) {
	box := &outbox{}
	Remind(box, []Bill{{Name: "Asha"}})
	want := []message{{"Asha", "Your bill is open."}}
	if !slices.Equal(box.got, want) {
		t.Errorf("sent %q, want %q", box.got, want)
	}
}
```

A small struct per message. Structs of comparable fields can be compared, so `slices.Equal` works.
:::

::: quiz What makes a function testable with a fake?
- [ ] It is short
- [ ] It uses a mock library
- [x] It gets its dependency from outside, through a small interface
---
If the function makes the real mail program itself, a test has no place to plug in anything else. Hand the dependency in, and ask only for the methods you call.
:::
