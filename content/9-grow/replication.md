---
title: "Replication: a second copy of the truth"
key: Replica
lead: One disk can die. So the database keeps a second machine up to date, by sending it everything it writes down. The copy also answers questions, but it is always a little behind.
hook: "Ravi writes the diary, and Meera copies it line by line in another house. If Ravi's house burns down, only the lines on their way are lost."
roots: failure, truth, distance
links: "write-ahead-log: the log that is sent to the copy; stale-caches: the same late reader in another place; consistency: which promises are left when there are copies; latency: how far is the second machine?"
terms: "leader = the database that takes the writes, also called primary; follower = a copy that plays the leader's log again, also called replica or standby; replication lag = how far a follower is behind; failover = making a follower the new leader"
docs: "Log-Shipping Standby Servers, PostgreSQL 16 | https://www.postgresql.org/docs/16/warm-standby.html"
---
```scene alt="Ravi writes line 5 into a diary. Meera, in another house, has copied up to line 3. Line 4 is flying between them."
ground(204,8,134); ground(204,186,312); path('M160 200V30',{c:'dim',dash:true}); const a=person(38,202,{who:'ravi',look:'r',pose:'read',mood:'calm'}); paper(74,92,48,112,'1\n2\n3\n4\n5'); person(284,202,{who:'meera',look:'l',pose:'read',mood:'happy'}); paper(200,92,48,112,'1\n2\n3'); box(148,96,24,24,'4',{fill:'y',mono:true}); arrow([126,108],[144,108],{head:7}); arrow([176,108],[196,108],{head:7}); text(98,82,'leader',{size:14}); text(222,66,'follower',{size:14}); line(222,70,222,86,{c:'dim'}); text(160,24,'on its way',{size:14,c:'soft'})
```

::: why
A database keeps the truth on a disk, and disks and machines fail. A backup from last night brings back last night, not this morning. So a second machine must hold the same data, and must hold it now. That machine has to be somewhere else, or the same fire takes both. But somewhere else means distance, and distance takes time. Everything that is strange about replicas comes from this one gap: a change is on the first machine already, and not yet on the second.
:::

## A copy is a log, played again | replay the log | same changes, same order, same data

You know the [write-ahead log](@write-ahead-log): the database writes each change down before it does anything else. If another machine starts with the same data and repeats the same changes in the same order, it must end with the same data. So the leader sends its log.

```go plain file=node.go
package main

type Entry struct{ Key, Value string }

type Node struct {
	log  []Entry
	data map[string]string
}

func (n *Node) apply(e Entry) {
	n.log = append(n.log, e)
	n.data[e.Key] = e.Value
}

// follow plays the next entries of the leader's log, at most max.
func (n *Node) follow(leader *Node, max int) {
	from := len(n.log)
	to := min(from+max, len(leader.log))
	for _, e := range leader.log[from:to] {
		n.apply(e)
	}
}
```

```go run with=node.go
leader := &Node{data: map[string]string{}}
copy1 := &Node{data: map[string]string{}}

leader.apply(Entry{"tea", "350"})
leader.apply(Entry{"milk", "120"})
leader.apply(Entry{"tea", "400"})
copy1.follow(leader, 3)
fmt.Println(leader.data, len(leader.log))
fmt.Println(copy1.data, len(copy1.log))
```

One machine is the **leader** and takes all writes, so there is one order of changes. The others are **followers** and only play it again. They can still answer questions, and that gives you more machines for reading.

## The copy is behind | lag | a follower shows the past

By default PostgreSQL does not wait for the follower. The leader says "saved" as soon as its own disk has the change. The PostgreSQL documentation speaks of a delay that is typically under one second. That is short for a machine, and long enough for a person to press a button.

```go run with=node.go
leader := &Node{data: map[string]string{"name": "Asha"}}
follower := &Node{data: map[string]string{"name": "Asha"}}

leader.apply(Entry{"name", "Asha Rao"}) // a new name
fmt.Println("page after saving:", follower.data["name"])

follower.follow(leader, 1) // some moments later
fmt.Println("after a reload:   ", follower.data["name"])
```

Asha saved the new name and the next page shows the old one. The next thing Asha does is to save it again.

## Read your own writes | after a write | ask the leader, or wait for your line

Most people do not notice when they see a change of **somebody else** half a second late. They notice when their own is missing. There are two good ways out:

- For a short time after a person writes, send the reads of **this person** to the leader.
- Remember the position in the log of the last write, and ask only a follower that has come this far.

```go run with=node.go hl=3
func readFrom(leader, follower *Node, position int) string {
	name := "follower"
	if len(follower.log) < position {
		name = "leader" // the follower has not seen this write yet
	}
	return name
}

leader := &Node{data: map[string]string{}}
follower := &Node{data: map[string]string{}}
leader.apply(Entry{"name", "Asha Rao"})
mine := len(leader.log) // the server puts this into the session

fmt.Println("Ravi reads from the", readFrom(leader, follower, 0))
fmt.Println("Asha reads from the", readFrom(leader, follower, mine))
follower.follow(leader, 1)
fmt.Println("Asha reads from the", readFrom(leader, follower, mine))
```

In PostgreSQL the position is called LSN, and `pg_last_wal_replay_lsn()` tells how far a follower has come.

## When the leader dies | failover | what was not sent yet is lost

One follower becomes the new leader. This is a **failover**. What about the lines that had been written, and confirmed to the users, but not sent?

```go run with=node.go
leader := &Node{data: map[string]string{}}
follower := &Node{data: map[string]string{}}
for i := range 5 {
	leader.apply(Entry{fmt.Sprint("order ", i+1), "paid"})
}
follower.follow(leader, 3) // two lines are still on their way

leader = follower // the old machine is gone
fmt.Println("orders the new leader knows:", len(leader.data))
```

Two customers were told "paid", and nobody knows them. You can close this gap with **synchronous** replication: the leader says "saved" only after a follower has written the line to its disk too.

| | asynchronous | synchronous |
|---|---|---|
| a write waits for | the leader's disk | the follower's disk as well |
| leader dies | the last writes may be lost | nothing confirmed is lost |
| the only follower is away | writes go on | writes wait |

The last line is why people use two followers, and wait for whichever is first. In PostgreSQL you may choose for each transaction, with `synchronous_commit`.

::: trap A replica is not a backup
Somebody runs `delete from orders` without a `where`. The follower repeats it, faithfully, some milliseconds later. Now both copies are empty. A replica protects you from a broken **machine**. Against a wrong **command** you need backups from earlier, and you need to have tried once that you can bring them back.
:::

::: predict Two leaders
The leader does not answer for thirty seconds, so the follower is made the new leader. But the old machine was not dead. Only the cable was. It comes back and still believes that it is the leader. What goes wrong?
---
Both take writes, and each order number exists twice, with different content. Putting this together again is slow work by hand, and some of it may be lost. It is called **split brain**. Before a follower takes over, the old leader must be stopped for sure, or cut off so that nobody can write to it.
:::

::: exercise How far behind?
Write `lag(leader, follower *Node) int`, the number of log lines that the follower is missing. Then write `freshest`, which chooses from several followers the one to promote when the leader dies.
---
```go run with=node.go
func lag(leader, follower *Node) int {
	return len(leader.log) - len(follower.log)
}

func freshest(followers []*Node) *Node {
	return slices.MaxFunc(followers, func(a, b *Node) int {
		return cmp.Compare(len(a.log), len(b.log))
	})
}

leader := &Node{data: map[string]string{}}
a := &Node{data: map[string]string{}}
b := &Node{data: map[string]string{}}
for i := range 10 {
	leader.apply(Entry{fmt.Sprint(i), "x"})
}
a.follow(leader, 6)
b.follow(leader, 9)
fmt.Println(lag(leader, a), lag(leader, b))
fmt.Println("promote b:", freshest([]*Node{a, b}) == b)
```

`freshest` does not ask the leader, because at that moment there is none.
:::

::: quiz A user changes the address and then sees the old one. What is the most likely reason?
- [ ] The write was lost
- [x] The page was read from a follower that is a little behind
- [ ] The database does not support addresses in two places
---
Reload after a second and the new address is there. The write is safe on the leader. Send this person's reads to the leader for a moment, or to a follower that has reached their write.
:::
