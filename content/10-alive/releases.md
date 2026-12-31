---
title: "Releases: small, often, and with a way back"
key: Release
lead: Most trouble comes with a change, and you cannot stop changing. So make each change small, let a machine check it in the same way every time, show it to a few people first, and know how to go back.
hook: "You cross a river on stones: one small step, a look, then the next. And if a stone moves, you step back to the one that held."
roots: change, failure
links: "testing: the first gate of every release; migrations: the database changes in steps of its own; graceful-shutdown: each release stops the old copies; metrics-traces: without numbers a canary tells you nothing"
terms: "CI = continuous integration, a machine builds and tests every change; rolling release = replacing the copies one after the other; canary = a few users get the new version first; feature flag = a switch that turns new code on without a release; roll back = going back to the version before"
docs: "Canarying Releases, Google SRE | https://sre.google/workbook/canarying-releases/; Parallel Change | https://martinfowler.com/bliki/ParallelChange.html"
---
```scene alt="Zoya stands on the third of five stones in a river and looks at the next one. The two stones behind have ticks."
path('M8 176Q28 166 48 176T88 176T128 176T168 176T208 176T248 176T288 176T314 176V216H8Z',{fill:'b',sw:1.6}); for(const [x,f] of [[34,'g'],[92,'g'],[150,'y'],[208,'w'],[266,'w']]) path(`M${x-23} 176Q${x-20} 160 ${x} 160T${x+23} 176Q${x} 184 ${x-23} 176Z`,{fill:f}); tick(34,140,8); tick(92,140,8); const z=person(150,163,{who:'zoya',look:'r',mood:'happy',pose:'both'}); text(262,136,'next, small',{size:14,c:'soft'}); arrow([180,152],[206,152],{c:'soft',bend:-.4,head:7}); text(256,60,'one step,\nthen look',{size:15})
```

::: why
A running system that nobody touches is mostly quiet. When something breaks, a change is often the reason: new code, a new setting, a new table. You cannot test everything before, because real users do things that no test does. So assume that some releases **will** be wrong. Then the question is not how to avoid all mistakes, but how few people meet one, how soon you see it, and how fast it is gone.
:::

## Small steps | small and often | few suspects, quick to undo

Say that one change in fifty has a mistake that slips through. Collect fifty changes for one big release, or release each one when it is ready:

```go run
bad := 1.0 / 50
for _, n := range []int{1, 5, 50} {
	trouble := 1 - math.Pow(1-bad, float64(n))
	fmt.Printf("%2d changes at once: %2.0f%% of releases have trouble,"+
		" %2d suspects\n", n, trouble*100, n)
}
```

The number of mistakes is the same in the end. But with one change in each release, you know at once what it was, and you can take back exactly that one. A thing that you do every day also becomes boring, and boring is what you want.

## One path for everything | build once | the same steps, then the same file everywhere

A person forgets a step on a Friday, and a machine does not. So a server runs the same steps for every change. This is **continuous integration**, CI. For Go the steps are commands you already know:

```go plain file=main.go
package main

import "fmt"

var version = "unknown" // set when the program is built

func main() { fmt.Println("shop, version", version) }
```

```go plain file=main_test.go
package main

import "testing"

func TestVersion(t *testing.T) {
	if version == "" {
		t.Error("a program should know its version")
	}
}
```

```sh run with=main.go,main_test.go
$ test -z "$(gofmt -l .)" && echo well formatted
$ go vet ./...
$ go test ./...
$ go build -ldflags "-X main.version=4f2a91c" -o shop .
$ ./shop
```

If one step fails, the change stops there. The file that comes out at the end is built **once**. The same file, or the same [image](@containers), goes to the test system and then to the real one. If you build again for the real one, you ship something that nobody has tested. The version inside says exactly which code is running. Later, when you read a log, you will be glad of it.

## A few people first | rolling, canary, flag | watch a small part, then go on

- **Rolling**: replace one copy, wait until it is [ready](@graceful-shutdown), then the next. For a while old and new run side by side.
- **Canary**: give the new version a small part of the traffic, compare its [errors and times](@metrics-traces) with the old one, and only then go on. The name comes from the birds that miners took along to notice bad air.
- **Feature flag**: the new code is there, but a switch keeps it off. Turn it on for your own team, then for a few people, then for all. Off again takes a second.

How much does a canary save? A bad version fails 20 percent of its requests:

```go run
for _, share := range []float64{1.00, 0.05, 0.01} {
	fmt.Printf("new version for %3.0f%% of traffic: %.1f%% errors in all\n",
		share*100, share*0.20*100)
}
```

If the numbers are worse, **roll back** first and look for the reason later. Going back to a version that worked yesterday is nearly always faster and safer than a hurried repair.

## The database goes in steps | expand, contract | add first, remove when nobody uses it

Code can go back in a minute. A deleted column cannot. And during a rolling release, old and new code use the **same** database at the same time. So the database must fit both. You want to rename `mail` to `email`:

```sql run
create table users (id int primary key, mail text);
insert into users values (1, 'asha@example.com'), (2, 'ravi@example.com');

-- release 1, expand: write both columns, still read mail
alter table users add column email text;
insert into users values (3, 'om@example.com', 'om@example.com');
-- when no older copy runs any more: fill the old rows
update users set email = mail where email is null;
select count(*) as missing from users where email is null;

-- release 2: read email, still write both
-- release 3: read and write only email
-- release 4, contract: nobody uses the old column any more
alter table users drop column mail;
select * from users order by id;
```

This is called **expand and contract**, or parallel change. At every point you can go back by one version, and it still works. That is also why release 2 goes on writing the old column: release 1 would need it. It takes longer than one `rename`, and no user sees an error.

::: trap The way back that is not there
A release changes the code and drops the old column in one step. An hour later the new code turns out to be wrong. You roll back the code, and it asks for a column that is gone. Now both versions are broken. Before each release, ask: can yesterday's code run on today's database? If not, it is one step too large.
:::

::: predict Go on or go back?
The canary gets 200 requests and has 3 errors. In the same time, the old version gets 3800 requests and has 2 errors. "Only three errors", says a colleague. What do you do?
---
Go back. Compare the shares, not the numbers: 1.5 percent against about 0.05 percent. With so few requests chance plays a part, but a rate almost thirty times higher is reason enough to stop and look. Stopping costs an hour. Going on may cost all users.
:::

::: exercise A switch for one in ten
Write `on(flag, user string, percent int) bool`. It turns a feature on for about `percent` of all users. The same user must always get the same answer, and another flag must choose other users.
---
```go run
func on(flag, user string, percent int) bool {
	sum := sha256.Sum256([]byte(flag + "/" + user))
	return binary.BigEndian.Uint64(sum[:8])%100 < uint64(percent)
}

count, both := 0, 0
for i := range 10_000 {
	user := fmt.Sprint("user-", i)
	if on("new-basket", user, 10) {
		count++
		if on("dark-page", user, 10) {
			both++
		}
	}
}
fmt.Println("on for", count, "of 10000, both flags for", both)
fmt.Println(on("new-basket", "asha", 10) == on("new-basket", "asha", 10))
```

The flag is a part of the hash, or the same ten percent would test every new thing. When you raise the number to 20, everybody who had the feature keeps it. Remove the flag from the code when all have it: old switches are a trap for the next reader.
:::

::: quiz A new version makes trouble. What do you do first?
- [ ] Look for the mistake and send a repaired version
- [ ] Wait for more numbers, to be sure
- [x] Go back to the version before, then look for the reason
---
Every minute of looking is a minute in which people see errors. After the way back you have time to think, and the logs and numbers of the bad version are still there.
:::
