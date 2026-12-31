---
title: "DNS: from a name to an address"
key: DNS
lead: People remember names, machines need numbers. DNS is a question that your computer asks before nearly every connection. You can write that question by hand, byte for byte.
hook: "Ask at the information desk, write the answer on your hand, and ask again when the ink has faded."
roots: distance, change
links: "addresses: what the answer looks like; stale-caches: the ink on your hand, in general; releases: move to a new server by changing a name; strings: letters and lengths as bytes; load-balancing: one name may have several addresses"
terms: "DNS = the worldwide system that finds the address for a name; resolver = a server that looks names up for you and remembers the answers; TTL = time to live, how many seconds an answer may be kept; record = one entry for a name, of a type such as A or CNAME; authoritative server = the server that has the original records of a name"
docs: "RFC 1035: Domain names, implementation | https://www.rfc-editor.org/rfc/rfc1035.html; Name Resolution in package net | https://pkg.go.dev/net#hdr-Name_Resolution"
---
```scene alt="Asha asks at an information desk where tea.example is. Meera behind the desk answers with a number. Asha keeps a note of 192.0.2.7, good for 300 seconds."
ground(204); person(256,192,{who:'meera',look:'l',mood:'happy',pose:'hips',k:.92,say:'192.0.2.7',smono:true,sx:256}); path('M200 146H312V204H200Z',{fill:'s'}); path('M194 138H314V148H194Z',{fill:'w'}); text(256,180,'names',{size:15,free:true}); person(74,202,{who:'asha',look:'r',mood:'happy',pose:'hold',hr:[110,140],say:'tea.example?',smono:true,sx:74}); box(108,150,78,22,'192.0.2.7',{fill:'y',mono:true,size:12}); text(147,192,'for 300 s',{size:14})
```

::: why
A number would be enough for the network. But numbers are hard to remember, and they **change**: a shop moves to another machine and wants to keep its customers. So one more step is put in between. The name stays, the number behind it may change, and somebody keeps the list. One list for the whole world would be too large and too busy, so the list is shared out, and answers are remembered for a while.
:::

## A tree of names, read from the right | the tree | each level knows who knows the next

```scene w=640 h=210 alt="Your computer asks a resolver. The resolver asks three servers one after the other: the root, the server for example, and the server for tea.example, which knows the address." cap="The resolver does the walking. Next time it remembers."
person(48,178,{who:'asha',look:'r',mood:'calm',pose:'hold'}); ground(180,10,120); box(170,86,104,50,'resolver',{fill:'y'}); arrow([84,112],[166,112],{label:'1'}); arrow([166,126],[84,126]); box(420,14,196,38,'root',{fill:'w'}); box(420,72,196,38,'server of example.',{fill:'w'}); box(420,130,196,38,'server of tea.example.',{fill:'g'}); arrow([278,98],[416,34],{label:'2',lx:-8}); arrow([278,110],[416,91],{label:'3',ly:-1}); arrow([278,124],[416,148],{label:'4',ly:1}); text(520,192,'has the address',{size:14,c:'soft'}); text(222,156,'remembers',{size:14})
```

`www.tea.example` is a path from right to left. The root knows who is responsible for `example`, that server knows who is responsible for `tea.example`, and this one has the original **records**. Your computer does not walk this way itself. It asks a **resolver**, usually one of your internet provider or your company.

## The question, byte by byte | the packet | 12 bytes of header, then the name

A question is one small packet, normally sent with UDP: no connection, one packet there, one back. The header has a number to match question and answer, some flags, and four counters. Then comes the name. There are no dots in it. Each part has its **length** in front, and a 0 ends the name.

```go run type
func question(id uint16, name string) []byte {
	b := binary.BigEndian.AppendUint16(nil, id)
	b = append(b, 0x01, 0x00)             // please walk for me
	b = append(b, 0, 1, 0, 0, 0, 0, 0, 0) // one question
	for part := range strings.SplitSeq(name, ".") {
		b = append(b, byte(len(part)))
		b = append(b, part...)
	}
	b = append(b, 0)
	return append(b, 0, 1, 0, 1) // type A, class internet
}

q := question(7, "tea.example")
fmt.Println(len(q), "bytes")
fmt.Printf("% x\n%q\n", q[:12], q[12:])
```

In the last line you see it: length 3, `tea`, length 7, `example`, and a 0. (Go prints the byte 7 as `\a`.) You could write the whole packet with a pencil.

## The answer has a best-before date | TTL | seconds that you may remember it

We have no internet in this lesson, so the program plays both sides. A tiny server answers on UDP, and the client reads the reply.

```go run hl=17,45
package main

import (
	"encoding/binary"
	"fmt"
	"net"
	"net/netip"
	"time"
)

func answer(q []byte) []byte {
	r := append([]byte{}, q...)
	r[2], r[3] = 0x81, 0x80              // this is a reply, no error
	r[7] = 1                             // with one record
	r = append(r, 0xc0, 12)              // name: see byte 12
	r = append(r, 0, 1, 0, 1)            // type A, class internet
	r = append(r, 0, 0, 0x01, 0x2c)      // TTL: 300 seconds
	return append(r, 0, 4, 192, 0, 2, 7) // 4 bytes: the address
}

func serve(c net.PacketConn) {
	buf := make([]byte, 512)
	for {
		n, from, err := c.ReadFrom(buf)
		if err != nil {
			return
		}
		c.WriteTo(answer(buf[:n]), from)
	}
}

func main() {
	server, _ := net.ListenPacket("udp", "127.0.0.1:5353")
	go serve(server)

	conn, _ := net.Dial("udp", "127.0.0.1:5353")
	conn.SetDeadline(time.Now().Add(time.Second))
	conn.Write([]byte("\x00\x07\x01\x00\x00\x01\x00\x00\x00\x00\x00\x00" +
		"\x03tea\x07example\x00\x00\x01\x00\x01"))
	r := make([]byte, 512)
	n, err := conn.Read(r)
	fmt.Println(n, "bytes", err)

	rec := r[n-16 : n] // our one record is the last 16 bytes
	ttl := binary.BigEndian.Uint32(rec[6:10])
	addr, _ := netip.AddrFromSlice(rec[12:16])
	fmt.Println(addr, "for", ttl, "seconds")
}
```

The **TTL**, time to live, says how long anybody may keep the answer. So most questions are answered from memory, nearby and fast. The price: after a change, some people keep getting the old address until their copy is too old. Before you move a server, lower the TTL, wait until the old TTL has passed, and then move.

## More than one kind of record | record types | A, AAAA, CNAME, MX, TXT, NS

| Type | What it says about a name |
|---|---|
| `A` | its IPv4 address |
| `AAAA` | its IPv6 address |
| `CNAME` | "this is only another name for ..." |
| `MX` | which machine takes its mail |
| `TXT` | any text, often used to prove that the name is yours |
| `NS` | which servers are responsible for it |

In a program you rarely see this. `net.Dial("tcp", "tea.example:80")` asks for you, and `net.DefaultResolver.LookupNetIP(ctx, "ip", name)` gives you the addresses. Before it asks the network, your system usually looks into the file `/etc/hosts`. That is where `localhost` comes from.

::: trap A name that is remembered too long
You changed the record an hour ago, and one server still talks to the old machine. Look for the copy: the resolver, the operating system, a connection that has stayed open. An open connection never asks DNS again, because it has its address already.
:::

::: predict What happens to a 70-letter part of a name?
In front of each part stands one byte for its length. RFC 1035 allows at most 63. Why not 255, when a byte could hold it?
---
The two highest bits of that byte have a second job. If both are 1, the byte is no length but the start of a **pointer**: "the name goes on at byte so-and-so". That is the `0xc0, 12` in the answer above, and it saves writing the name twice. Six bits are left for the length, and six bits count to 63.
:::

::: exercise Read a name back
Write `readName(b []byte) string`. It gets the bytes that begin with the first length and returns the name with dots. You may assume that there is no pointer in it.
---
```go run
func readName(b []byte) string {
	var parts []string
	for len(b) > 0 && b[0] != 0 {
		n := int(b[0])
		if n >= len(b) {
			return "" // broken packet
		}
		parts = append(parts, string(b[1:1+n]))
		b = b[1+n:]
	}
	return strings.Join(parts, ".")
}

fmt.Println(readName([]byte("\x03www\x03tea\x07example\x00")))
fmt.Printf("%q\n", readName([]byte("\x09tea")))
```

The second call has a length that lies. The bytes come from a stranger, so check before you slice. Otherwise one packet stops your program.
:::

::: quiz You moved a site to a new address. The old TTL was 86400 seconds. How long may some visitors still reach the old machine?
- [ ] A few seconds
- [x] Up to about a day
- [ ] For ever, until they restart
---
86400 seconds are 24 hours. Whoever asked right before the change may keep the old answer that long. That is why you lower the TTL ahead of time.
:::
