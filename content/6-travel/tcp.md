---
title: "TCP: order out of a network that loses things"
key: TCP
lead: The network promises nothing. Packets get lost, arrive twice or in the wrong order. TCP makes a clean stream of bytes out of that, with numbers and receipts.
hook: "Send a book as postcards and number each card. Then your friend can sort them, and ask for number 3 once more."
roots: distance, failure
links: "streams: a connection is an io.Reader and an io.Writer; dns: uses single packets without all this; latency: why round trips decide so much; retries: the same idea one floor higher; http-versions: what one lost packet can hold up"
terms: "packet = a small piece of data that travels alone; TCP = a protocol that turns packets into an ordered stream of bytes; sequence number = the position of a byte in the stream; acknowledgement = the message that says up to which byte everything has arrived; handshake = the exchange that opens a connection; round trip = the time for one message there and one back"
docs: "RFC 9293: Transmission Control Protocol | https://www.rfc-editor.org/rfc/rfc9293.html; Package net | https://pkg.go.dev/net"
---
```scene alt="Zoya has received postcards number 1, 2 and 4 and laid them out in a row with a gap. She calls to Ravi: number 3 again, please."
ground(204); person(246,196,{who:'zoya',look:'l',mood:'think',pose:'point',k:.96,say:'3 again, please',sx:236}); path('M184 166V204M304 166V204'); const c=(x,n,f)=>box(x,136,28,22,n,{fill:f,size:14,r:2}); path('M170 158H318V166H170Z',{fill:'w'}); c(180,'1','w'); c(212,'2','w'); box(244,136,28,22,'',{dash:true,c:'r',fill:'p',r:2}); c(276,'4','w'); person(52,202,{who:'ravi',look:'r',mood:'happy',pose:'give'}); box(82,118,28,22,'3',{fill:'y',size:14,r:2}); arrow([116,130],[164,130],{dash:true})
```

::: why
Bytes travel in **packets**, usually of 1,500 bytes at most, and each one finds its own way. A machine on the way may have too many of them and throw some away. Two packets can take different ways and overtake each other. Nobody tells you. But a program wants to read a file, not a puzzle. So the two ends have to agree on a way to notice what is missing, to ask again, and to put everything in order. That agreement is TCP.
:::

## Numbers and receipts | seq and ack | every byte has a number, receipts come back

The sender gives every byte a number. The receiver sorts by it, throws doubles away, and sends back an **acknowledgement**: "I have everything before number n". What is not acknowledged in time is sent again. Here is the receiver's half in a few lines:

```go run type
type packet struct {
	seq  int
	data string
}

type receiver struct {
	next    int // the first byte I am still waiting for
	waiting map[int]string
	stream  string
}

func (r *receiver) take(p packet) (ack int) {
	if p.seq >= r.next {
		r.waiting[p.seq] = p.data
	}
	for data, ok := r.waiting[r.next]; ok; data, ok = r.waiting[r.next] {
		delete(r.waiting, r.next)
		r.stream += data
		r.next += len(data)
	}
	return r.next
}

r := &receiver{waiting: map[int]string{}}
arrived := []packet{{0, "hello "}, {9, "all of "}, {0, "hello "},
	{16, "you"}, {6, "to "}}
for _, p := range arrived {
	ack := r.take(p)
	fmt.Printf("got %2d, ack %2d, stream %q\n", p.seq, ack, r.stream)
}
```

"ack 6" comes again and again: a sign for the sender that number 6 is missing. When it arrives at last, everything behind it is let through at once. Until then your program sees **nothing** of the later bytes, although they have been there for a while.

## Hello costs a round trip | handshake | SYN, SYN-ACK, ACK, then data

Before the first byte, both sides tell each other where they begin to count.

```scene w=640 h=230 alt="Client and server, with time running downwards. SYN goes to the server, SYN and ACK come back, then ACK and the first data go over." cap="One full round trip passes before the first useful byte may leave."
box(40,14,110,32,'client',{fill:'y'}); box(490,14,110,32,'server',{fill:'b'}); line(95,46,95,222,{c:'dim'}); line(545,46,545,222,{c:'dim'}); arrow([99,60],[541,92]); text(320,61,'SYN: I count from 5000',{size:14}); arrow([541,104],[99,136]); text(290,106,'SYN and ACK: fine, I count from 900',{size:14}); arrow([99,148],[541,180]); text(320,149,'ACK, and my first bytes',{size:14}); path('M78 60H70V136H78',{c:'r'}); text(36,94,'one\nround\ntrip',{size:13,c:'r'}); text(320,212,'time runs downwards',{size:13,c:'soft'})
```

Light in glass covers about 200 km in a millisecond. To a server 6,000 km away and back, that is at least 60 ms, and no faster computer will change it. Keep this number in your head: it is the reason for reusing connections, for caches near the user, and for much of the history of [HTTP](@http-versions).

## A connection is a Reader and a Writer | net.Conn | Accept, then read and write

```go test file=main.go quiet
package main

import (
	"fmt"
	"io"
	"net"
)

func main() {
	l, err := net.Listen("tcp", "127.0.0.1:7000")
	if err != nil {
		fmt.Println(err)
		return
	}
	for {
		conn, err := l.Accept() // waits for the next caller
		if err != nil {
			fmt.Println(err)
			return
		}
		go func() {
			defer conn.Close()
			n, _ := io.Copy(conn, conn) // say back what you hear
			fmt.Println("echoed", n, "bytes")
		}()
	}
}
```

```sh run with=main.go
$ go run . &
$ printf 'hello\nis anybody there?\n' | nc -N 127.0.0.1 7000
$ sleep 0.2
```

`Accept` gives you one connection per caller, and each gets a [goroutine](@goroutines), so a slow caller does not hold up the others. `io.Copy(conn, conn)` works because a connection is both ends of a [stream](@streams). `nc` is a small program that connects its keyboard to a socket: very useful for looking at protocols.

## There are no messages in a stream | no borders | one Write is not one Read

This is the mistake that nearly everybody makes once:

```go run
l, _ := net.Listen("tcp", "127.0.0.1:0")
go func() {
	conn, _ := net.Dial("tcp", l.Addr().String())
	conn.Write([]byte("buy tea"))
	conn.Write([]byte("sell tea"))
}()

conn, _ := l.Accept()
time.Sleep(50 * time.Millisecond) // the reader is busy
buf := make([]byte, 100)
n, _ := conn.Read(buf)
fmt.Printf("%q\n", buf[:n])
```

Two writes, one read. It can also be the other way round: one large write arrives in many small reads. TCP keeps the order of the **bytes** and nothing else. Where one message ends and the next begins, the two programs have to say themselves: with a line end, or with a length in front. HTTP uses both, as you will [see next](@http-by-hand).

::: trap It worked on localhost
On your own machine nothing gets lost, and a small message nearly always arrives in one piece. So code that takes one `Read` for one message passes every test at home and fails in the wild. Read with `bufio.Reader`, `io.ReadFull` or a length, never with a single `Read` and hope.
:::

::: predict The cable is cut. When does the reader notice?
Your program waits in `conn.Read`. Somebody pulls out the plug of the other machine. What does `Read` return, and when?
---
Perhaps nothing for a very long time. No packet arrives to say goodbye, and silence looks the same as "nothing to say". Go sends small keep-alive questions on TCP connections by default and gives up when they stay unanswered, but that takes a while. If you do not want to wait so long, set a limit yourself with `conn.SetReadDeadline`.
:::

::: exercise A length in front
Write `send(w io.Writer, msg string) error` and `receive(r io.Reader) (string, error)`. Put the length of the message in front as four bytes, so that borders survive.
---
```go run
func send(w io.Writer, msg string) error {
	b := binary.BigEndian.AppendUint32(nil, uint32(len(msg)))
	_, err := w.Write(append(b, msg...))
	return err
}

func receive(r io.Reader) (string, error) {
	var head [4]byte
	if _, err := io.ReadFull(r, head[:]); err != nil {
		return "", err
	}
	n := binary.BigEndian.Uint32(head[:])
	if n > 1<<20 {
		return "", errors.New("message too long")
	}
	msg := make([]byte, n)
	_, err := io.ReadFull(r, msg)
	return string(msg), err
}

var wire bytes.Buffer // stands for the connection
send(&wire, "buy tea")
send(&wire, "sell tea")
fmt.Println(receive(&wire))
fmt.Println(receive(&wire))
fmt.Println(receive(&wire))
```

`io.ReadFull` reads until the slice is full, however many pieces come. The check for one megabyte matters: without it, a stranger could send a huge number and make you ask for all that memory.
:::

::: quiz You call conn.Write three times. How many Read calls does the other side need?
- [ ] Exactly three
- [ ] Exactly one
- [x] Nobody can say, because TCP keeps only the order of the bytes
---
The pieces may be joined or split on the way. If borders matter, put them into the data.
:::
