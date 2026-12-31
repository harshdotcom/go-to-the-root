---
title: "Why databases: write a file and pull the plug"
key: Database
lead: You can keep your data in a file. Try it, and you meet four problems, one after the other. A database is the collected answer to them.
hook: "The light goes out in the middle of a line. Tomorrow nobody can say what the line was going to be."
roots: truth, failure, many
links: "mutex: a lock helps inside one program, but not between two; streams: a file is written in pieces, and a crash can fall between them; write-ahead-log: how the first problem is solved; stateless: servers can come and go when the state lives elsewhere"
terms: "database = a program or library whose job is to keep data right through crashes and many users; ACID = atomic, consistent, isolated, durable, the four promises of a transaction; atomic = happens completely or not at all; durable = once confirmed, it survives a crash"
docs: "PostgreSQL glossary: ACID | https://www.postgresql.org/docs/16/glossary.html; Transactions, a tutorial | https://www.postgresql.org/docs/16/tutorial-transactions.html"
---
```scene alt="Asha writes a line in a big book. The lamp above her goes dark, and the line stops in the middle of a word."
ground(204); line(214,6,214,34); path('M190 58L202 34H226L238 58Z',{fill:'k'}); path('M206 66Q214 74 222 66',{c:'dim'}); cross(256,48,8); const a=person(84,202,{who:'asha',look:'r',mood:'oh',hr:[122,134]}); line(122,134,136,118,{sw:3.4}); path('M130 158L142 112H288L300 158Z',{fill:'w'}); line(214,112,214,158); text(152,128,'pen 20',{size:13,anchor:'start',mono:true,free:true}); text(146,146,'ink 5',{size:13,anchor:'start',mono:true,free:true}); path('M190 146Q196 138 200 148',{c:'r'}); line(130,160,302,160,{sw:3}); line(148,160,148,204); line(286,160,286,204)
```

::: why
Memory forgets when the power goes. So everything that must last has to be written to a disk. That sounds like one line of code, `os.WriteFile`. But writing takes time, and things can happen **during** that time: the program crashes, the power fails, or somebody else writes too. And later you want to find one thing among a million without reading them all. None of this is special to one program, so people solved it once, properly, and called it a database.
:::

## A crash leaves half a file | half done | old data gone, new data cut

`os.Create` first empties the file and then you write. Here the program "dies" in between: it writes only the first part.

```go run type hl=6-7
save := func(orders map[string]int, crash bool) {
	b, _ := json.Marshal(orders)
	if crash {
		b = b[:len(b)/2] // the power went out here
	}
	f, _ := os.Create("orders.json")
	f.Write(b)
	f.Close()
}

save(map[string]int{"pen": 20, "ink": 5}, false)
save(map[string]int{"pen": 19, "ink": 5}, true)

b, _ := os.ReadFile("orders.json")
var orders map[string]int
fmt.Println(string(b), json.Unmarshal(b, &orders))
```

The new state is broken and the old one is gone. The trick against it: write a **new** file beside the old one, and then rename it. On Linux and other Unix systems a rename swaps the name in one step, so a reader sees the old file or the new one, never half of one. For a config file, that is enough. For orders, three problems are left.

## Two writers, one winner | two at once | the later save erases the other

```go run
os.WriteFile("stock.txt", []byte("10"), 0o644)
read := func() int {
	b, _ := os.ReadFile("stock.txt")
	n, _ := strconv.Atoi(string(b))
	return n
}
write := func(n int) {
	os.WriteFile("stock.txt", []byte(strconv.Itoa(n)), 0o644)
}

asha := read()
ravi := read()
write(asha - 1) // Asha buys one
write(ravi - 1) // Ravi buys one
fmt.Println("two sold, left:", read())
```

Nine, and it should be eight. A [mutex](@mutex) cannot help when Asha and Ravi use two programs on two machines. Someone in the middle has to put them in order.

## One among many | find one | without order you read them all

```go run vary
var file strings.Builder
for i := range 1_000_000 {
	fmt.Fprintf(&file, "%d,customer%d\n", i, i)
}

start, read := time.Now(), 0
for line := range strings.Lines(file.String()) {
	read++
	if strings.HasPrefix(line, "777777,") {
		break
	}
}
fmt.Println("lines read:", read)
fmt.Println("time:", time.Since(start).Round(time.Millisecond))
```

All this work for one customer, and that is from memory, not from a disk. With a hundred visitors per second, your server would do nothing else. A database keeps [sorted helpers](@indexes) beside the data and finds the row in a few steps.

## Four promises | ACID | all, right, alone, for ever

Turn each problem into a promise, and you have the four letters that people quote. They are about a **transaction**: a group of steps that belong together.

| The problem | The promise |
|---|---|
| half written | **A**tomic: all of the steps, or none |
| nonsense gets in | **C**onsistent: the rules you declared hold afterwards |
| two at once | **I**solated: others do not see your unfinished work |
| the power fails | **D**urable: what was confirmed is still there after a crash |

Here is the shop again, in PostgreSQL. Two people buy at the same time, and it counts to eight:

```sql run sessions
A> create table stock (item text primary key, n int check (n >= 0));
A> insert into stock values ('pen', 10);
A> begin;
A> update stock set n = n - 1 where item = 'pen';
B> update stock set n = n - 1 where item = 'pen';
A> commit;
B> select n from stock;
```

B had to wait for a moment, and that is the point: somebody put them in order. PostgreSQL is a server that many programs talk to over TCP. SQLite is a database too, but as a library inside your program, with one file. The promises are the same.

::: trap A file that holds everything
"It is only a small JSON file, I write it all each time."

```go run
orders := map[int]string{}
for i := range 100_000 {
	orders[i] = "a pen and a bottle of ink"
}
orders[7] = "two pens"
b, _ := json.Marshal(orders)
fmt.Println("one order changed, bytes written:", len(b))
```

A few letters changed and megabytes are written. The more you sell, the slower each sale gets, and the longer the time in which a crash can hit.
:::

::: predict What does a reader see?
Program A writes a file of 100 MB with `os.WriteFile` over the old one. In the middle of it, program B reads this file. What does B get: the old content, the new content, or something else?
---
Something else: the beginning of the new content, as much as is written so far. Nothing tells B that the file is not finished. With "write a new file, then rename", B gets the whole old file or the whole new one.
:::

::: exercise Save without half a file
Write `save(name string, data []byte) error` that writes to a second file and then renames it. Call `Sync` before closing, so that the bytes are on the disk before the name changes.
---
```go run
func save(name string, data []byte) error {
	f, err := os.Create(name + ".new")
	if err != nil {
		return err
	}
	defer f.Close()
	if _, err := f.Write(data); err != nil {
		return err
	}
	if err := f.Sync(); err != nil {
		return err
	}
	return os.Rename(name+".new", name)
}

fmt.Println(save("stock.txt", []byte("9")))
b, _ := os.ReadFile("stock.txt")
fmt.Println(string(b))
```

This is atomic, for one file. (To be sure that the new **name** also survives a power cut, a careful program calls `Sync` on the folder too.) It does not help with two writers, and each save writes everything again. Two promises of four.
:::

::: quiz A server answers "your order is saved", and one second later the power fails. After the restart the order is missing. Which promise was broken?
- [ ] Atomic
- [ ] Isolated
- [x] Durable
- [ ] Consistent
---
Durable means that a confirmed change survives. The usual reason for such a loss is that the bytes were still in memory, in a buffer on the way to the disk, when the answer went out.
:::
