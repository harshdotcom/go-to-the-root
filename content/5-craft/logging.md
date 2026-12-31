---
title: "Logging: write down what you will ask later"
key: Log
lead: Your program runs on a machine that you cannot see, often while you sleep. What it writes down is all you will know the next morning. So write facts that a machine can search.
hook: "After the accident nobody can ask the plane. They can only read what the recorder wrote down before."
roots: failure, trust
links: "time: every line begins with an instant; streams: a log is a stream of lines; context: a request number travels with it; metrics-traces: numbers and paths beside the lines"
terms: "log = lines a program writes about what it did; structured log = a log whose lines are made of named values; level = how serious a line is; handler = the part of slog that gives a line its form and sends it off"
docs: "Package log/slog | https://pkg.go.dev/log/slog; Structured Logging with slog | https://go.dev/blog/slog"
---
```scene alt="A plane has crashed and only its tail sticks out of the ground. Kabir looks through a magnifying glass at the orange box that recorded everything."
ground(204); path('M232 204L250 132L266 98L290 90L282 140L304 150L300 160L276 160L268 204Z',{fill:'w'}); path('M266 98L290 90L286 116L262 120Z',{fill:'b'}); for(const [x,y] of [[222,196],[212,200],[290,198],[304,200]]) line(x,y,x+8,y-6); box(126,164,72,40,'',{fill:'r',r:9}); line(126,178,198,178); text(162,196,'recorder',{size:13,free:true}); path('M176 160Q186 136 168 126M186 160Q204 132 186 116',{c:'dim'}); const p=person(56,202,{who:'kabir',look:'r',mood:'think',pose:'hold',hr:[98,146],say:'08:14:07 fuel low',smono:true,sx:100}); glass(108,154,13)
```

::: why
A running program has no face. When it answers slowly on Tuesday at 3:12, the values that explain it are gone from memory a moment later. You cannot stop it and look, because people are using it. So the program has to keep a diary while it works. And because a busy one writes millions of lines, no person will read them in order. The lines have to be made for questions like "all errors of customer 42".
:::

## Facts have names | key and value | fixed message, facts as pairs

Compare two ways to write down the same event:

```text
Order 812 of Asha failed after 31ms: card refused
msg="order failed" order=812 buyer=Asha took=31ms err="card refused"
```

The first is a sentence. To find all orders above 800 you would have to take sentences apart. The second is a **structured log**. Go has it in `log/slog`: first a message that is always the same, then pairs of a name and a value.

```go run vary type
log := slog.New(slog.NewTextHandler(os.Stdout, nil))

log.Info("order saved", "order", 811, "buyer", "Asha")
log.Error("order failed", "order", 812, "err", errors.New("card refused"))
```

Keep the message the same every time and put what changes into the pairs. Then you can count "order failed" and group by `err`.

## How serious is it? | level | Debug, Info, Warn, Error: set a border

Each line has a **level**. The handler drops all lines below its border, which is Info if you say nothing.

```go run vary
opts := &slog.HandlerOptions{Level: slog.LevelWarn}
log := slog.New(slog.NewTextHandler(os.Stdout, opts))

log.Debug("cache looked up", "key", "a7")
log.Info("order saved", "order", 811)
log.Warn("disk almost full", "percent", 91)
log.Error("cannot save order", "order", 812)
```

A rule that works: **Error** means that somebody should look at it. If nobody has to do anything, it is Info. A log full of errors that everybody ignores hides the one that matters.

## JSON for the machines | JSON handler | one object per line, same calls

On a server, other programs collect the lines from many machines and make them searchable. They like one JSON object per line. Your calls stay the same. You change only the **handler**, once, in `main`.

```go run vary hl=1,3
log := slog.New(slog.NewJSONHandler(os.Stdout, nil))

req := log.With("request", "r-5510", "path", "/orders")
req.Info("started")
req.Info("finished", "status", 201, "took", 31*time.Millisecond)
```

`With` gives you a logger that adds the same pairs to every line. All lines of one request then carry its number, and you can pull them out from between the others. The JSON handler writes a duration as a whole number of nanoseconds, so put the unit into the name if people will read it: `"took_ms", 31`.

## What never goes in | no secrets | a log is copied, kept and widely read

Logs are sent to other machines, kept for months and read by many people. So passwords, session tokens, keys and card numbers do not belong there, and private data only when you truly need it. You can make a type protect itself: `slog` asks a value for its `LogValue` first.

```go run vary hl=3-5
type Token string

func (Token) LogValue() slog.Value {
	return slog.StringValue("[hidden]")
}

log := slog.New(slog.NewTextHandler(os.Stdout, nil))
log.Info("login", "user", 42, "token", Token("s3cr3t-9f"))
```

Do not log a whole request or a whole struct "to be safe". You no longer know what is in it.

::: trap A pair with one half missing
```go run novet vary
log := slog.New(slog.NewTextHandler(os.Stdout, nil))
log.Info("order saved", 811)
log.Info("order saved", "order", 811, "buyer")
```

The compiler cannot see it, because the pairs are ordinary arguments. `slog` marks them with `!BADKEY` instead of failing. `go vet` finds both lines. `go test` runs this check too, and stops until they are repaired.
:::

::: predict How many times will this error be in the log?
```go run stderr vary
func load() error {
	err := errors.New("disk is gone")
	slog.Error("load", "err", err)
	return err
}

func start() error {
	if err := load(); err != nil {
		slog.Error("start", "err", err)
		return fmt.Errorf("start: %w", err)
	}
	return nil
}

if err := start(); err != nil {
	slog.Error("main", "err", err)
}
```
---
Three times, for one failure. Either [handle an error or return it](@wrapping-errors), not both. Return it with more words, and log it once at the top, where you know what it means for the request.
:::

::: exercise A quiet program with a loud switch
Write a program that logs at Info, but at Debug when the environment variable `DEBUG` is `1`. Give it one Debug and one Info line.
---
```go run env="DEBUG=1" vary
level := slog.LevelInfo
if os.Getenv("DEBUG") == "1" {
	level = slog.LevelDebug
}
opts := &slog.HandlerOptions{Level: level}
log := slog.New(slog.NewTextHandler(os.Stdout, opts))

log.Debug("reading configuration")
log.Info("ready")
```

The switch is in one place, and nobody has to change the code to see more.
:::

::: quiz Which line helps most when customer 42 complains?
- [ ] `log.Info("Something went wrong!!!")`
- [x] `log.Error("payment failed", "customer", 42, "err", err)`
- [ ] `log.Info(fmt.Sprintf("payment of %d failed: %v", 42, err))`
---
It has a fixed message, a named value to search for and the reason. In the last one the number is buried in a sentence, and the level says that all is well.
:::
