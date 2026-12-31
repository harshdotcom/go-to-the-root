---
title: "Addresses: which machine, which program"
key: Address
lead: To reach a program on another computer you need two numbers. The IP address finds the machine, and the port finds the program on it.
hook: "The street and the house number bring the postman to the building. The number on the door brings him to you."
roots: distance, trust
links: "dns: people type names, and names become these numbers; tcp: a connection is a pair of such addresses; structs: netip.Addr is a small value that can be compared; containers: the same port numbers, once more, inside a box"
terms: "IP address = the number of a machine on a network; port = a number from 0 to 65535 that says which program on the machine is meant; socket = one end of a connection, held by a program; loopback = the address that always means this machine itself; to listen = to tell the system that you want the connections for a port"
docs: "Package net/netip | https://pkg.go.dev/net/netip; Package net | https://pkg.go.dev/net; RFC 6335: port numbers | https://www.rfc-editor.org/rfc/rfc6335.html"
---
```scene alt="A house with the sign 192.0.2.7 has three doors with the numbers 22, 80 and 5432. The postman Dev stands in front of door 80 with a letter that is addressed to 192.0.2.7:80."
ground(204); path('M112 72L212 30L312 72Z',{fill:'s'}); box(118,72,188,132,'',{fill:'w',r:1}); text(212,62,'192.0.2.7',{mono:true,size:15,free:true}); const d=(x,n,f)=>{ box(x-19,130,38,74,'',{fill:f,r:1}); dot(x+12,170,2.4); text(x,122,n,{mono:true,size:15,free:true}); }; d(150,'22','p'); d(212,'80','y'); d(274,'5432','p'); person(62,202,{who:'dev',look:'r',mood:'happy',walk:true,pose:'hold',hr:[90,138]}); box(66,138,44,26,'',{fill:'w',r:2}); path('M66 138L88 153L110 138'); text(58,66,'to :80',{mono:true,size:14})
```

::: why
A cable carries bytes and knows nothing about you. Between your machine and another one there may be twenty more, and each has to decide where to send the bytes next. For that, every machine needs a number that can be read from the outside of the packet. And when the bytes arrive, the machine has many programs running. A second number has to say which one the bytes are for.
:::

## A number for the machine | IP address | 4 bytes or 16: which machine

`192.0.2.7` looks like text, but it is four bytes, written with dots for people. Four bytes give about 4.3 billion addresses, too few for all the machines of the world. So there is a second kind, IPv6, with 16 bytes.

```go run type
v4 := netip.MustParseAddr("192.0.2.7")
v6 := netip.MustParseAddr("2001:db8::7")
fmt.Println(v4.As4())
fmt.Println(v6.As16())
fmt.Println(len(v6.AsSlice()), "bytes")

home := netip.MustParsePrefix("192.168.1.0/24")
fmt.Println(home.Contains(netip.MustParseAddr("192.168.1.42")))
fmt.Println(home.Contains(v4))
```

IPv6 is written in groups of hexadecimal digits, and `::` stands for a row of zeros. `/24` means that the first 24 bits are the same for the whole network, like the street in an address. The rest is the house number.

Some addresses have a special meaning:

```go run
for _, s := range []string{"127.0.0.1", "::1", "192.168.1.42", "8.8.8.8"} {
	a := netip.MustParseAddr(s)
	fmt.Println(a, a.IsLoopback(), a.IsPrivate())
}
```

`127.0.0.1` and `::1` are **loopback**: "this machine itself". The name `localhost` stands for them. Private addresses are used again and again in homes and offices, and cannot be reached from the internet directly.

## A number for the program | port | 0 to 65535: which program on it

A program asks the operating system: "all connections for port 8080, please". That is called **listening**. Normally only one program can have a port at an address. The second one is told no:

```go run
first, err := net.Listen("tcp", "127.0.0.1:8080")
fmt.Println(first.Addr(), err)

_, err = net.Listen("tcp", "127.0.0.1:8080")
fmt.Println(err)
```

Some ports are agreed by everybody: 80 for HTTP, 443 for HTTPS, 5432 for PostgreSQL. They are habits that save you from asking, no law of nature. On many systems a normal user may not listen on ports below 1024. With port 0, the system picks a free one for you, which is handy in tests.

The caller needs a port as well, so that the answer finds its way back. The system gives it one:

```go run vary
l, _ := net.Listen("tcp", "127.0.0.1:0")
go net.Dial("tcp", l.Addr().String())

conn, _ := l.Accept()
fmt.Println("mine: ", conn.LocalAddr())
fmt.Println("yours:", conn.RemoteAddr())
```

Each end that a program holds is a **socket**. The four numbers together, my address and port, your address and port, name one connection. That is why thousands of clients can talk to one port 80 at the same time.

## Who may knock? | listen address | 127.0.0.1 only me, 0.0.0.0 everyone

A machine has several addresses: loopback, one for the cable, one for the wireless network. When you listen, you choose which of them count. Loopback includes all addresses that begin with 127, so on Linux we can play a second address on one machine (macOS sets up only `127.0.0.1`):

```go test file=main.go quiet
package main

import (
	"fmt"
	"net"
	"os"
)

func main() {
	l, err := net.Listen("tcp", os.Args[1])
	if err != nil {
		fmt.Println(err)
		return
	}
	for {
		conn, err := l.Accept()
		if err != nil {
			return
		}
		fmt.Fprintln(conn, "hello from", conn.LocalAddr())
		conn.Close()
	}
}
```

```sh run with=main.go
$ go build -o hello .
$ ./hello 127.0.0.1:8080 &
$ nc 127.0.0.1 8080
$ nc -v 127.0.0.2 8080
$ ./hello 0.0.0.0:9090 &
$ nc 127.0.0.2 9090
```

`127.0.0.1:8080` accepts knocks at this one address only. `0.0.0.0` is not a machine. It means **every address I have**. Strictly it speaks of IPv4 only, but Go's `"tcp"` takes the IPv6 addresses too where the system allows it, the same as with the address left out, as in `:9090`. If you want IPv4 alone, say `"tcp4"`. During development, `127.0.0.1` keeps your half-finished program away from the café's wireless network.

::: trap It works on my machine, but not in the container
A program that listens on `127.0.0.1` inside a [container](@containers) can only be reached from inside that container, because each one has a loopback of its own. The message outside is "connection refused" or "connection reset". Listen on `0.0.0.0` there. The other way round is worse: a database that listens on `0.0.0.0` on a server in the internet will be found by strangers sooner or later.
:::

::: predict Which of these can listen at the same time?
Program A has `127.0.0.1:8080`. B wants `127.0.0.1:8081`, C wants `127.0.0.2:8080`, D wants `127.0.0.1:8080` too.
---
B and C can. B has another port, C has another address (on Linux, where all of 127 is ready to use). D asks for exactly the same pair and gets "address already in use".
:::

::: exercise Is it from the office?
The office network is `10.20.0.0/16`. Write `fromOffice(remote string) bool` for texts like `"10.20.3.4:51123"`. For a text that is no address, return false.
---
```go run
func fromOffice(remote string) bool {
	office := netip.MustParsePrefix("10.20.0.0/16")
	ap, err := netip.ParseAddrPort(remote)
	if err != nil {
		return false
	}
	return office.Contains(ap.Addr().Unmap())
}

fmt.Println(fromOffice("10.20.3.4:51123"))
fmt.Println(fromOffice("[::ffff:10.20.3.4]:51123"))
fmt.Println(fromOffice("10.21.3.4:51123"), fromOffice("office"))
```

A server that listens on IPv6 and IPv4 may see an IPv4 caller as `::ffff:10.20.3.4`. `Unmap` takes the wrapping off. And note: an address says where a packet came from, it does not prove who sent it. It is no replacement for a login.
:::

::: quiz A server listens on 127.0.0.1:8080. Who can reach it?
- [x] Only programs on the same machine
- [ ] Everybody in the same network
- [ ] Everybody who knows the address
---
Loopback never leaves the machine. From another computer, `127.0.0.1` means that other computer.
:::
