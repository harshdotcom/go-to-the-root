---
title: "HTTP by hand: a text with a plan"
key: HTTP
lead: Behind every page and every app stands a very plain agreement about lines of text. In this lesson you write a small web server from a bare connection, and a real program talks to it.
hook: "A request is a letter with fixed places: first what you want, then the notes, an empty line, then the contents."
roots: bytes, trust
links: "tcp: gives you the stream that has no borders; streams: lines are cut out of it with bufio; http-server: the same work, done for you; fuzzing: code that reads bytes from strangers deserves it; safe-methods: what GET and POST promise"
terms: "HTTP = the protocol in which clients ask for things and servers answer; request line = the first line of a request, with method, target and version; header = a named note about the message; body = the contents, after the empty line; status code = a number that says how it went, such as 200 or 404"
docs: "RFC 9112: HTTP/1.1 | https://www.rfc-editor.org/rfc/rfc9112.html"
---
```scene alt="Kabir holds up a large sheet of paper. On it stand GET /tea, two lines of notes, an empty line that is marked, and a box for the contents."
ground(204); person(48,202,{who:'kabir',look:'r',mood:'happy',pose:'hold',hr:[92,132]}); path('M92 22H286L300 36V192H92Z',{fill:'w'}); path('M286 22V36H300'); path('M96 32H282V56H96Z',{fill:'y'}); text(104,49,'POST /tea HTTP/1.1',{mono:true,size:14.5,anchor:'start'}); text(104,76,'Host: shop.example',{mono:true,size:13,anchor:'start',c:'soft'}); text(104,95,'Content-Length: 5',{mono:true,size:13,anchor:'start',c:'soft'}); line(104,116,288,116,{dash:true,c:'dim'}); text(196,112,'(empty line)',{size:12.5,c:'soft'}); box(104,132,184,44,'green',{mono:true,size:17,fill:'b'})
```

::: why
A [TCP connection](@tcp) is a stream of bytes with no borders and no meaning. If you send "tea", does the other side know whether you want some or have some? Two programs that were written by people who never met must agree beforehand: what comes first, how a note looks, and above all, **where the message ends**. HTTP is that agreement. Its first versions are plain text, so you can read along.
:::

## A request is a few lines | request line, header | what I want, then notes, an empty line

```http
GET /tea?sort=price HTTP/1.1
Host: shop.example
Accept: text/plain

```

The **request line** has three words: the method, the target and the version. Then come **headers**, one per line, with a name and a value. `Host` must be there, because one machine may serve many names. An empty line says "that was all my notes". Every line ends with two bytes, `\r\n`.

The answer has the same form. Only the first line is different:

```http
HTTP/1.1 200 OK
Content-Type: text/plain
Content-Length: 10

green tea
```

## Read it, answer it | the server | read a line, read notes, write the same way back

This is a web server without `net/http`. Read it from `main` upwards.

```go test file=main.go quiet hl=15,26,34,44 type
package main

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
)

func handle(conn net.Conn) error {
	defer conn.Close()
	in := bufio.NewReader(conn)
	line, err := in.ReadString('\n')
	if err != nil {
		return err
	}
	header := map[string]string{}
	for {
		h, err := in.ReadString('\n')
		if err != nil {
			return err
		}
		h = strings.TrimSpace(h)
		if h == "" {
			break // the empty line
		}
		name, value, _ := strings.Cut(h, ":")
		header[strings.ToLower(name)] = strings.TrimSpace(value)
	}
	size, _ := strconv.Atoi(header["content-length"])
	body := make([]byte, min(max(size, 0), 1000))
	if _, err := io.ReadFull(in, body); err != nil {
		return err
	}
	word := strings.Fields(line)
	if len(word) != 3 {
		fmt.Fprint(conn, "HTTP/1.1 400 Bad Request\r\n\r\n")
		return nil
	}
	text := fmt.Sprintf("you sent %s to %s with %q\n", word[0], word[1], body)
	fmt.Fprint(conn, "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\n")
	fmt.Fprintf(conn, "Content-Length: %d\r\n", len(text))
	fmt.Fprintf(conn, "Connection: close\r\n\r\n%s", text)
	return nil
}

func main() {
	l, err := net.Listen("tcp", "127.0.0.1:8080")
	if err != nil {
		fmt.Println(err)
		return
	}
	for {
		conn, err := l.Accept()
		if err != nil {
			return
		}
		go handle(conn)
	}
}
```

Names of headers may be written in capitals or not, so the server makes them all small.

## Real programs understand it | curl -v and nc | what goes out has >, what comes in <

`curl` is a web client for the terminal. With `-v` it shows both sides of the talk: `>` is what it sends, `<` is what comes back.

```sh run with=main.go
$ go run . &
$ curl -sv -d 'green' http://127.0.0.1:8080/tea 2>&1 | grep '^[<>]'
$ printf 'GET /cup HTTP/1.1\r\nHost: x\r\n\r\n' | nc 127.0.0.1 8080
$ printf 'hello?\r\n\r\n' | nc 127.0.0.1 8080
```

The second client is `nc`, and here you typed the request yourself. To the server there is no difference. It cannot tell a browser from a person with a terminal, and that is worth remembering for all [questions of trust](@validation).

## Where does the body end? | Content-Length | count the bytes and say it first

Headers end at the empty line. The body may hold anything, empty lines too, so it needs another way. The sender counts first and writes the number of **bytes** into `Content-Length`. The reader then takes exactly that many.

And if nobody knows the length yet, because the answer is made while it is being sent? Then HTTP/1.1 sends **chunks**: a length, a piece, a length, a piece, and a piece of length 0 at the end. In both cases it is the length in front that you met [with TCP](@tcp). HTTP/2 and HTTP/3 have the same methods, headers and status codes, but pack them into bytes and not into lines.

::: trap Counting letters in place of bytes
```go test file=short.go quiet
package main

import (
	"fmt"
	"net"
	"unicode/utf8"
)

func main() {
	l, _ := net.Listen("tcp", "127.0.0.1:8080")
	conn, _ := l.Accept()
	conn.Read(make([]byte, 4096))
	text := "für Müller"
	fmt.Fprintf(conn, "HTTP/1.1 200 OK\r\nContent-Length: %d\r\n\r\n%s",
		utf8.RuneCountInString(text), text)
	conn.Close()
}
```

```sh run with=short.go
$ go run . &
$ curl -s http://127.0.0.1:8080/; echo '|'
```

The text has 10 letters and 12 bytes, so the last two bytes were cut off. `len(text)` counts bytes, and here that is the right thing.
:::

::: predict What does the client do?
A server says `Content-Length: 20`, sends 5 bytes and keeps the connection open. What does the client do?
---
It waits. By the agreement 15 more bytes are on their way, and an honest client has no reason to doubt it. Only a time limit gets it out. If the server closes the connection, the client reports that the answer was cut short. One wrong number, and both sides sit there in silence.
:::

::: exercise Read the target
Write `target(line string) (path, query string, err error)` for a request line such as `GET /tea?sort=price HTTP/1.1`. A line that does not have three words is an error.
---
```go run
func target(line string) (path, query string, err error) {
	word := strings.Fields(line)
	if len(word) != 3 {
		return "", "", fmt.Errorf("bad request line %q", line)
	}
	path, query, _ = strings.Cut(word[1], "?")
	return path, query, nil
}

fmt.Println(target("GET /tea?sort=price HTTP/1.1"))
fmt.Println(target("GET /tea HTTP/1.1"))
fmt.Println(target("hello"))
```

A real server does more: it decodes `%20`, refuses strange characters and limits the length. That is a good reason to use the standard library from the next lesson on.
:::

::: quiz How does a server know that the headers are over?
- [x] There is an empty line
- [ ] The first header says how many there are
- [ ] The client closes the connection
---
The empty line is the border between notes and contents. For the contents themselves there is `Content-Length`, or chunks.
:::
