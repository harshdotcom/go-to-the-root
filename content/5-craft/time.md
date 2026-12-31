---
title: "Time: one moment, many clocks"
key: Time
lead: An instant is the same everywhere, but the clocks on the wall show it differently. Keep the two apart, and most trouble with time never starts.
hook: "Asha and Dev talk on the phone at the same moment. Their clocks do not agree, and both are right."
roots: truth, distance
links: "context: a deadline is an instant, a timeout is a duration; timeouts: every wait needs a longest time; idempotency: old keys are forgotten after a duration; tables-keys: which column type keeps an instant"
terms: "instant = one point on the line of time, the same for everybody; duration = a length of time, such as 90 seconds; location = the rules that turn an instant into the reading of a clock in one region; UTC = the common time that all others are measured from; monotonic clock = a clock inside the computer that only goes forward"
docs: "Package time | https://pkg.go.dev/time; Package testing/synctest | https://pkg.go.dev/testing/synctest; Testing concurrent code with testing/synctest | https://go.dev/blog/synctest"
---
```scene alt="Asha and Dev talk on the phone. Above Asha a clock shows half past five, above Dev a clock shows one o'clock."
ground(196); line(160,24,160,196,{c:'dim',dash:true}); clock(118,54,24,75,170); clock(202,54,24,-90,-60); text(118,98,'17:30',{mono:true,size:14}); text(202,98,'13:00',{mono:true,size:14}); person(52,190,{who:'asha',look:'r',mood:'happy',hr:[70,94],label:'Pune'}); person(268,190,{who:'dev',look:'l',mood:'happy',hr:[250,94],label:'Berlin'}); path('M74 86L70 100',{sw:6}); path('M246 86L250 100',{sw:6}); path('M84 128C110 150 210 150 236 128',{dash:true,c:'b'}); text(160,164,'the same moment',{size:14})
```

::: why
The earth is round, so noon is not at the same moment everywhere. People made local time for daily life, and changed its rules whenever a government wanted to. A computer needs something steadier: one line of time for all machines, on which "before" and "after" are clear. So there are two questions, and they need two answers. **When** did it happen? And what did the **clock on the wall** say there?
:::

## A point and a length | instant, duration | a place on the line, or a distance

`time.Time` is an instant. `time.Duration` is a length: a whole number of nanoseconds with a nice way to print itself.

```go run type
start := time.Date(2027, time.March, 1, 9, 30, 0, 0, time.UTC)
end := start.Add(90 * time.Minute)

fmt.Println(end)
fmt.Println(end.Sub(start))
fmt.Println(end.After(start), end.Weekday())
```

Instant plus duration gives an instant. Instant minus instant gives a duration. Two instants cannot be added, and Go offers no way to try.

A bare number is no duration that you want to read: `time.Sleep(5)` sleeps five **nano**seconds. Write the unit: `5 * time.Second`.

## One instant, many readings | store UTC | convert only when you show it

A **location** knows the rules of a region, summer time included. `In` changes the reading, never the instant.

```go run
call := time.Date(2027, time.July, 1, 12, 0, 0, 0, time.UTC)
for _, name := range []string{"Asia/Kolkata", "Europe/Berlin"} {
	loc, err := time.LoadLocation(name)
	if err != nil {
		fmt.Println(err)
		return
	}
	local := call.In(loc)
	fmt.Println(local.Format("Mon 02 Jan 15:04 MST"), local.Equal(call))
}
```

Save and send instants in UTC. Turn them into local time at the last moment, for the person who looks. For a meeting **in the future**, save the local time and the name of the place as well: if the rules change until then, people will still meet at ten o'clock on their own clock.

In the text of `Format` you do not write `YYYY-MM-DD`. You write how one certain moment would look: Monday, 2 January 2006, 15:04:05. In that order it counts 1 2 3 4 5 6: month, day, hour (3 in the afternoon), minute, second, year.

## Two clocks in your computer | monotonic | wall clock tells, the other measures

The **wall clock** is corrected from time to time, and can jump back. Then "end minus start" would be negative. So the computer has a second clock that knows no date and only goes forward, the **monotonic clock**. `time.Now` reads both, and `time.Since` uses the second one.

```go run vary
start := time.Now()
time.Sleep(20 * time.Millisecond)
fmt.Println("took", time.Since(start))
fmt.Println(start)
fmt.Println(start.Round(0))
```

The `m=+0.000...` at the end is the monotonic reading, in seconds since the program started. It means nothing on another machine, so it is lost when you save or send a time. Measure within one program with `time.Since`. Compare instants with `Equal`, not with `==`, because `==` looks at the location and the monotonic reading too.

## Tests that do not wait | synctest | a bubble whose clock runs by itself

How do you test that something gives up after an hour? Inside a **bubble** of `testing/synctest` time is not real. When all goroutines in it wait, the clock jumps to the next moment at which something happens.

```go test args="-v"
func TestGivesUp(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		start := time.Now()
		ctx, cancel := context.WithTimeout(t.Context(), time.Hour)
		defer cancel()
		<-ctx.Done()
		t.Log(ctx.Err(), "after", time.Since(start))
	})
}
```

An hour passed in the bubble, and nothing on your watch. This works for channels, timers and sleeps. A goroutine that waits for a real network does not count as waiting, so the clock would stand still.

::: trap The layout that nobody understands
```go run novet
t := time.Date(2027, time.December, 31, 18, 5, 0, 0, time.UTC)
fmt.Println(t.Format("YYYY-MM-DD"))
fmt.Println(t.Format("2006-01-02"))
fmt.Println(t.Format("2006-02-01"))
fmt.Println(t.Format(time.RFC3339))
```

The first layout has no part that Go knows, so it comes out as it went in. The third one mixes up day and month, and on 3 March nobody would notice. (`go vet` knows this one and warns.) When a machine will read it, use the ready-made `time.RFC3339`.
:::

::: predict Is a day always 24 hours long?
In Berlin the clocks go forward by one hour on 28 March 2027.

```go run
loc, _ := time.LoadLocation("Europe/Berlin")
t := time.Date(2027, time.March, 27, 12, 0, 0, 0, loc)
fmt.Println(t.Add(24 * time.Hour).Format("02 Jan 15:04"))
fmt.Println(t.AddDate(0, 0, 1).Format("02 Jan 15:04"))
```
---
No. That day has 23 hours. `Add` moves along the line of time, `AddDate` turns the page of the calendar. "In 24 hours" and "tomorrow at the same time" are different wishes.
:::

::: exercise Open or closed?
A shop in Pune is open from 9:00 to 18:00, every day. Write `open(now time.Time, loc *time.Location) bool` for an instant that may come from anywhere.
---
```go run
func open(now time.Time, loc *time.Location) bool {
	h := now.In(loc).Hour()
	return 9 <= h && h < 18
}

pune, err := time.LoadLocation("Asia/Kolkata")
if err != nil {
	fmt.Println(err)
	return
}
fmt.Println(open(time.Date(2027, 5, 3, 3, 29, 0, 0, time.UTC), pune))
fmt.Println(open(time.Date(2027, 5, 3, 3, 30, 0, 0, time.UTC), pune))
```

India is five and a half hours ahead of UTC, so 3:30 UTC is 9:00 in Pune. Because `now` comes in as a parameter, you can test any moment you like.
:::

::: quiz You want to know how long a request took. What do you use?
- [ ] The difference of two texts from time.Now().Format
- [ ] Two UTC times from two machines
- [x] time.Since with a start taken in the same program
---
Only that uses the monotonic clock, which nobody corrects. Clocks of two machines never agree exactly, so their difference may even be negative.
:::
