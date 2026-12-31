---
title: "Write-ahead log: note it first, then do it"
key: Log first
lead: Before a database changes its files of tables and indexes, it writes down what it is going to do. One short line at the end of one file. This is the trick behind "saved" in PostgreSQL and in many other databases.
hook: "The waiter writes your order down before he does anything else. Whatever happens in the kitchen, the slip knows."
roots: truth, failure, distance
links: "streams: a log is a stream that you write and read again; why-databases: the crash that this solves; replication: send the same log to a second machine; queues: a log can also be a queue"
terms: "write-ahead log = a file to which every change is added before it is made elsewhere; fsync = the call that waits until the bytes are really on the disk; checksum = a small number computed from data, to notice when the data changed; recovery = bringing the data up to date from the log after a crash; checkpoint = the moment up to which all changes stand in the main files"
docs: "Write-Ahead Logging, PostgreSQL | https://www.postgresql.org/docs/16/wal-intro.html; Reliability, PostgreSQL | https://www.postgresql.org/docs/16/wal-reliability.html"
---
```scene alt="Dev, the waiter, writes on a pad with one long list of orders. Behind him the kitchen shelves are in disorder and a pot falls."
ground(204); const d=person(70,202,{who:'dev',look:'r',mood:'think',hr:[108,136]}); line(108,136,120,122,{sw:3.2}); paper(112,96,72,84,'2 tea\n1 soup\n3 rice',{size:13,hl:3}); text(148,86,'first',{size:14}); line(208,84,308,84,{sw:3}); line(208,130,308,130,{sw:3}); box(220,60,22,24,'',{fill:'b'}); box(276,106,22,24,'',{fill:'s'}); path('M252 160L280 150L288 172L260 182Z',{fill:'y'}); path('M248 164Q236 156 246 148',{}); path('M262 140V130M276 138V126M290 142V134',{c:'dim'}); spark(236,196,8); text(258,44,'later',{size:14,c:'soft'})
```

::: why
A sale touches many places: the order, the stock, three indexes. They lie in different parts of the disk, and a disk cannot change them all in one moment. So a crash can always fall between two of them. The way out is to find **one** thing that a disk can do nearly at once: add a few bytes to the end of one file. If that short line is safe, all the slow work after it can be done again. If the line is not there, nothing has happened yet.
:::

## The intention goes first | log first | the line is the truth, the rest follows

```scene w=640 h=210 alt="Step one: an order goes to the end of a log file, marked with fsync. Step two: the answer saved. Step three, later: three table files in different places." cap="The answer goes out after step 1. Step 3 may take its time, and may be repeated."
box(16,70,96,44,'stock - 1',{fill:'y'}); arrow([114,92],[158,92],{label:'1'}); cells(162,70,['..','..','..',['new','y']],{cw:46,h:44,size:13}); text(254,54,'the log, one file',{size:14}); text(254,140,'fsync: wait until it is on the disk',{size:13,c:'soft'}); arrow([254,150],[90,180],{c:'g'}); text(150,188,'2  "saved"',{size:15,anchor:'start',c:'g'}); arrow([350,82],[456,38],{dash:true}); arrow([350,92],[456,102],{dash:true}); arrow([350,102],[456,166],{dash:true}); text(404,46,'3',{size:15}); box(460,18,160,40,'table',{fill:'w'}); box(460,82,160,40,'index 1',{fill:'w'}); box(460,146,160,40,'index 2',{fill:'w'})
```

PostgreSQL calls it WAL, from "write-ahead log". The rule in its documentation: changes to the data files are written only after the log records that describe them are safely stored. A commit has to wait for one file, not for all of them.

## Only fsync means saved | fsync | Write returns before the disk has it

`Write` hands the bytes to the operating system, which keeps them in memory and writes them later. `Sync` (the system call is named fsync) waits for the disk. That is the expensive part:

```go run vary type hl=7-9
write := func(records int, syncEach bool) time.Duration {
	f, _ := os.Create("log")
	defer f.Close()
	start := time.Now()
	for range records {
		f.WriteString("stock pen -1\n")
		if syncEach {
			f.Sync()
		}
	}
	f.Sync()
	return time.Since(start).Round(10 * time.Microsecond)
}

fmt.Println("a Sync after each of 200:", write(200, true))
fmt.Println("200 records, one Sync:   ", write(200, false))
```

So a database lets many transactions share one fsync when they arrive together. And because the log only grows at its end, the disk does not have to jump between places.

## Build one: length, checksum, data | a record | the checksum finds the torn end

A crash can cut the last record in the middle. A reader must notice that, so each record says how long it is and carries a checksum of its data.

```go test file=wal.go quiet hl=11-14,28-30
package main

import (
	"encoding/binary"
	"hash/crc32"
	"io"
	"os"
)

func appendRecord(f *os.File, data []byte) error {
	b := binary.LittleEndian.AppendUint32(nil, uint32(len(data)))
	b = binary.LittleEndian.AppendUint32(b, crc32.ChecksumIEEE(data))
	b = append(b, data...)
	if _, err := f.Write(b); err != nil {
		return err
	}
	return f.Sync()
}

// replay calls do for each good record and returns where the good part ends.
func replay(f *os.File, do func(data []byte)) (good int64) {
	all, _ := io.ReadAll(f)
	for b := all; len(b) >= 8; {
		size := uint64(binary.LittleEndian.Uint32(b))
		sum := binary.LittleEndian.Uint32(b[4:])
		if size == 0 || size > uint64(len(b)-8) {
			break // cut off, or only empty bytes
		}
		data := b[8 : 8+size]
		if crc32.ChecksumIEEE(data) != sum {
			break // damaged
		}
		do(data)
		b = b[8+size:]
		good += int64(8 + size)
	}
	return good
}
```

## After the crash, replay | replay | do again what the log says

Three sales are logged. Then the power fails during the third: we cut five bytes off the file.

```go run with=wal.go hl=15-20
package main

import (
	"fmt"
	"io"
	"os"
)

func main() {
	f, _ := os.Create("shop.log")
	for _, sale := range []string{"pen", "ink", "pen"} {
		appendRecord(f, []byte(sale))
	}
	info, _ := f.Stat()
	f.Truncate(info.Size() - 5) // the crash
	f.Close()

	f, _ = os.OpenFile("shop.log", os.O_RDWR, 0)
	stock := map[string]int{"pen": 10, "ink": 10}
	good := replay(f, func(data []byte) { stock[string(data)]-- })
	fmt.Println("of", info.Size(), "bytes,", good, "are good:", stock)

	f.Truncate(good) // throw the torn end away
	f.Seek(0, io.SeekEnd)
	appendRecord(f, []byte("ink"))
}
```

Two whole sales come back. The third is gone, and that is honest: its `Sync` never returned, so nobody was told "saved".

A log would grow for ever. So from time to time a database makes sure that all changes up to some point stand in the main files. That is a **checkpoint**. The log before it is not needed for recovery any more.

::: trap The error of Sync
Many programs write `f.Sync()` and `f.Close()` without looking at the error, as the small examples above do. In a real log this error is the answer to the only question that matters. If `Sync` fails, you do not know what is on the disk, and you must not say "saved". Do not call it a second time and trust that answer either: PostgreSQL stops itself after a failed fsync and starts again from its log.
:::

::: predict Which stock is right?
The log holds "stock pen = 9" and then "stock pen = 8". The crash came after both were logged, and nobody knows whether the table has 10, 9 or 8. Recovery replays both. What is the result? And if the log said "stock pen minus 1" twice?
---
With "= 9" and "= 8" the result is 8, wherever the table was: these records are [idempotent](@safe-methods). With "minus 1" twice, a table that already has 8 would end at 6. Then every page has to remember up to which record it is up to date, so that recovery skips the old ones. PostgreSQL does keep such a mark on each page.
:::

::: exercise A damaged middle
Use `wal.go`. Log three words, then change one byte **inside the second** record's data. Which words does `replay` give back? Why is it right not to go on with the third?
---
```go run with=wal.go
package main

import (
	"fmt"
	"os"
)

func main() {
	f, _ := os.Create("w.log")
	for _, w := range []string{"one", "two", "three"} {
		appendRecord(f, []byte(w))
	}
	f.WriteAt([]byte("X"), 11+8) // first letter of "two"
	f.Seek(0, 0)
	replay(f, func(data []byte) { fmt.Println(string(data)) })
}
```

Only "one". Later records may build on the damaged one, so replaying them could make a state that never existed. A torn end is normal. Damage in the middle is an alarm, and a real database would tell you.
:::

::: quiz When may the server answer "saved"?
- [ ] When the table and all its indexes are written to the disk
- [x] When the log record is on the disk
- [ ] When `Write` on the log file has returned without an error
---
From the log, all the rest can be done again. `Write` alone is not enough, because the bytes may still be in the memory of the operating system.
:::
