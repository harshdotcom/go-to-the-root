---
title: "HTTP 1.1, 2 and 3: fewer people waiting in line"
key: Versions
lead: Methods, headers and status codes are the same in all three. What changed is how the messages share a connection. Each new version removed one queue in which others had to wait.
hook: "One slow customer in front, and the whole queue waits, even the child who wants a single apple."
roots: distance, many
links: "tcp: the queue that HTTP/2 could not remove; tls: is built into HTTP/3; http-client: chooses the version for you; latency: why waiting in line hurts most at the slow end; beyond-rest: gRPC needs HTTP/2"
terms: "head-of-line blocking = one slow or lost thing at the front holds up everything behind it; stream = one request with its answer inside a shared connection of HTTP/2 or HTTP/3; multiplexing = sending pieces of many streams over one connection, mixed; QUIC = a transport protocol on top of UDP that knows about streams and has TLS 1.3 built in"
docs: "RFC 9113: HTTP/2 | https://www.rfc-editor.org/rfc/rfc9113.html; RFC 9114: HTTP/3 | https://www.rfc-editor.org/rfc/rfc9114.html; http.Protocols | https://pkg.go.dev/net/http#Protocols"
---
```scene alt="At the only checkout Dev stands with a huge full trolley. Behind him the child Om holds a single apple and is unhappy."
ground(204); path('M8 150H74V204H8Z',{fill:'s'}); path('M4 142H80V152H4Z',{fill:'w'}); text(41,184,'1',{size:20,free:true}); path('M92 126H170L160 176H102Z',{fill:'w'}); line(104,126,110,176); line(131,126,131,176); line(158,126,152,176); line(97,150,165,150); path('M170 126L182 116'); ring(108,196,7,7,{fill:'k'}); ring(154,196,7,7,{fill:'k'}); box(98,96,30,30,'',{fill:'y'}); box(130,86,34,40,'',{fill:'b'}); box(104,72,26,24,'',{fill:'g'}); box(134,64,24,22,'',{fill:'r'}); person(204,202,{who:'dev',look:'l',mood:'calm',hr:[182,118]}); const o=person(276,202,{who:'om',look:'l',mood:'sad',pose:'hold',say:'Only one!'}); ring(o.hr[0],o.hr[1]-9,8,8,{fill:'r'}); path(`M${o.hr[0]} ${o.hr[1]-17}q2 -7 7 -7`,{c:'g'})
```

::: why
A page needs a hundred small things: pictures, styles, data. Asking for them one after the other over a long distance means waiting a hundred times. Opening a hundred connections means a hundred handshakes. The best would be one connection on which everything runs at the same time. The history of HTTP is the way to that, and at each step something else turned out to be the queue.
:::

## 1.1: one after the other | HTTP/1.1 | one request at a time per connection

In HTTP/1.1 the answers must come back in the order of the questions. In practice a client sends one request, waits for the answer, and only then uses the connection again. So a slow answer holds up whatever is behind it: **head-of-line blocking**. Clients get around it with several connections, each with its own handshake.

HTTP/2 cuts messages into small pieces, and each piece carries the number of its **stream**. So pieces of many answers can travel mixed on one connection. Let us measure it: five requests, 100 ms each, and only **one** connection allowed.

```go run vary hl=6,9
func five(http2 bool) {
	srv := httptest.NewUnstartedServer(http.HandlerFunc(
		func(w http.ResponseWriter, r *http.Request) {
			time.Sleep(100 * time.Millisecond)
		}))
	srv.EnableHTTP2 = http2
	srv.StartTLS()
	client := srv.Client()
	client.Transport.(*http.Transport).MaxConnsPerHost = 1

	proto := make(chan string, 5)
	start := time.Now()
	var wg sync.WaitGroup
	for range 5 {
		wg.Go(func() {
			if resp, err := client.Get(srv.URL); err == nil {
				proto <- resp.Proto
				resp.Body.Close()
			}
		})
	}
	wg.Wait()
	fmt.Println(<-proto, time.Since(start).Round(10*time.Millisecond))
}

five(false)
five(true)
```

The handler did not change. The server was not faster. Only the waiting in line is gone.

## 2: many streams on one connection | HTTP/2 | pieces with a number, mixed on one TCP

```scene w=640 h=250 alt="Three rows. HTTP/1.1: three answers one behind the other. HTTP/2: pieces of three answers mixed in one line, one piece is lost and everything behind it waits. HTTP/3: three separate lines, one piece is lost and only its own line waits." cap="The red piece got lost on the way and has to be sent again. Everything with a dashed edge has to wait."
const row=(y,t)=>text(14,y+18,t,{size:15,anchor:'start'}); row(20,'HTTP/1.1'); row(84,'HTTP/2'); row(172,'HTTP/3'); const p=(x,y,n,f,o={})=>box(x,y,38,26,n,{fill:f,mono:true,size:14,r:3,...o}); [['A','y'],['A','y'],['A','y'],['B','b'],['B','b'],['B','b'],['C','g'],['C','g'],['C','g']].forEach(([n,f],i)=>p(120+i*42,20,n,f)); text(556,38,'in order',{size:14,c:'soft'}); [['A','y'],['B','b'],['C','g'],['A','r'],['B','b'],['C','g'],['A','y'],['B','b'],['C','g']].forEach(([n,f],i)=>p(120+i*42,84,n,i>3?'p':f,i>3?{dash:true}:{})); text(556,102,'all wait',{size:14,c:'r'}); arrow([265,132],[265,114],{c:'r'}); text(265,146,'lost',{size:14,c:'r'}); [['A','y'],['A','r'],['A','p']].forEach(([n,f],i)=>p(120+i*42,154,n,f,i===2?{dash:true}:{})); [0,1,2].forEach(i=>p(120+i*42,184,'B','b')); [0,1,2].forEach(i=>p(120+i*42,214,'C','g')); text(262,172,'only A waits',{size:14,anchor:'start',c:'r'}); text(262,202,'arrives',{size:14,anchor:'start',c:'soft'}); text(262,232,'arrives',{size:14,anchor:'start',c:'soft'})
```

HTTP/2 also sends headers in a short form, so that the same long names are not repeated in every request. Browsers use it only together with TLS.

But all streams share one [TCP](@tcp) stream, and TCP hands bytes over strictly in order. It does not know that the pieces belong to different answers. If one packet is lost, everything behind it waits, also the pieces that have arrived. The queue has moved one floor down.

## 3: a transport that knows streams | HTTP/3 | QUIC over UDP: a loss stops one stream

You cannot change TCP quickly. It sits in every operating system, and in many boxes on the way that throw out what they do not know. So the new transport, **QUIC**, was built on top of UDP, which carries single packets and promises nothing. QUIC does the numbering and the asking again itself, for each stream alone. A lost packet holds up only the streams whose data it carried.

QUIC has TLS 1.3 inside, so one round trip opens the connection and secures it. Some networks block UDP. Then the client goes back to HTTP/2 over TCP. A server tells its clients about HTTP/3 with a header such as `Alt-Svc: h3=":443"`.

## What Go does for you | net/http | 1.1 and 2 built in, 3 needs another module

`net/http` speaks HTTP/1.1 and HTTP/2. Over TLS, client and server agree on the version during the handshake, and you need no extra line. HTTP/2 without TLS is possible between your own machines, if you switch it on:

```go test file=main.go quiet hl=14-16
package main

import (
	"fmt"
	"net/http"
	"time"
)

func hello(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintln(w, "you came with", r.Proto)
}

func main() {
	p := new(http.Protocols)
	p.SetHTTP1(true)
	p.SetUnencryptedHTTP2(true)
	srv := &http.Server{
		Addr:              "127.0.0.1:8080",
		Handler:           http.HandlerFunc(hello),
		Protocols:         p,
		ReadHeaderTimeout: 5 * time.Second,
	}
	fmt.Println(srv.ListenAndServe())
}
```

```sh run with=main.go
$ go run . &
$ curl -s http://127.0.0.1:8080/
$ curl -s --http2-prior-knowledge http://127.0.0.1:8080/
```

HTTP/3 is not among the protocols that `net/http` offers in Go 1.27. For it you add another module, such as `quic-go`, or let a [load balancer](@load-balancing) or a delivery network in front of you speak HTTP/3 to the browsers and HTTP/1.1 or 2 to you. Your handlers stay the same.

::: trap Expecting a faster handler
A new version removes waiting on the **way**. If your handler needs two seconds for a bad query, it needs two seconds in all three. Measure where the time goes first. And the gain depends on the road: with many small things over a long and lossy way it is large, between two machines in one room it is small.
:::

::: predict One packet is lost. Who waits?
Ten pictures are loading. One packet with a part of picture 4 is lost. Who has to wait: over ten connections of HTTP/1.1, over one connection of HTTP/2, over one of HTTP/3?
---
HTTP/1.1: only picture 4, because the others have connections of their own. HTTP/2: all whose bytes come after the lost packet. HTTP/3: only picture 4. So on a bad line HTTP/2 can be slower than ten old connections. HTTP/3 takes the good side of both.
:::

::: exercise Which version did we get?
Write `version(c *http.Client, url string) string` that returns the protocol of the answer. Call it against a test server with TLS and HTTP/2 switched on, and once more with a client that knows only HTTP/1.
---
```go run
func version(c *http.Client, url string) string {
	resp, err := c.Get(url)
	if err != nil {
		return err.Error()
	}
	defer resp.Body.Close()
	return resp.Proto
}

srv := httptest.NewUnstartedServer(http.NotFoundHandler())
srv.EnableHTTP2 = true
srv.StartTLS()
defer srv.Close()

c := srv.Client()
fmt.Println(version(c, srv.URL))

only1 := c.Transport.(*http.Transport).Clone()
only1.Protocols = new(http.Protocols)
only1.Protocols.SetHTTP1(true)
only1.TLSClientConfig.NextProtos = nil
fmt.Println(version(&http.Client{Transport: only1}, srv.URL))
```

Both talk to the same server. The two ends settle on a version in the handshake.
:::

::: quiz Why was HTTP/3 built on UDP and not on TCP?
- [ ] UDP is safer
- [x] TCP delivers all bytes in one order, so one loss holds up every stream
- [ ] UDP never loses packets
---
UDP loses as many packets as anything else on that cable. But it leaves the ordering to the layer above, and QUIC can order each stream alone.
:::
