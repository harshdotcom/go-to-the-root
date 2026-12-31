---
title: "Beyond REST: choose by the shape of the talk"
key: Other ways
lead: One question, one answer fits most of the web. Some talks have another shape. Look at who speaks, how often, and who starts, and the right tool follows.
hook: "A letter, a radio, a telephone and a doorbell: nobody asks which is best, only what you want to say."
roots: distance, many
links: "streams: an event stream is a body that does not end; channels: a hub gives each listener a channel of its own; http-versions: gRPC is built on the streams of HTTP/2; queues: the way inside a system, where webhooks are the way between companies"
terms: "server-sent events = one long HTTP answer in which the server sends message after message; WebSocket = a connection on which both sides may speak at any time; gRPC = calling functions on another machine, described in a proto file; GraphQL = a query language with which the client picks the fields; webhook = a request that a service sends to you when something happens; HMAC = a checksum that only someone with the secret key can make"
docs: "Server-sent events, HTML standard | https://html.spec.whatwg.org/multipage/server-sent-events.html; The WebSocket Protocol, RFC 6455 | https://www.rfc-editor.org/rfc/rfc6455.html; gRPC core concepts | https://grpc.io/docs/what-is-grpc/core-concepts/"
---
```scene alt="Four small pictures: an envelope for question and answer, a radio that sends without being asked, two joined telephones, and a doorbell that rings."
box(8,8,148,104,'',{fill:'w'}); path('M46 34H118V78H46Z M46 34L82 60L118 34',{fill:'y'}); text(82,102,'ask, get answer',{size:14}); box(164,8,148,104,'',{fill:'w'}); box(186,44,56,36,'',{fill:'y'}); ring(202,62,9,9,{fill:'w'}); line(222,56,234,56); line(222,66,234,66); line(230,44,246,22); path('M256 38Q266 50 256 62M268 30Q284 50 268 70M280 22Q302 50 280 78',{}); text(238,102,'one keeps sending',{size:14}); box(8,120,148,104,'',{fill:'w'}); path('M30 144Q18 170 30 196L42 190L38 182V158L42 150Z',{fill:'y'}); path('M134 144Q146 170 134 196L122 190L126 182V158L122 150Z',{fill:'y'}); path('M44 170Q58 156 70 170T96 170T120 170',{}); text(82,216,'both, any time',{size:14}); box(164,120,148,104,'',{fill:'w'}); path('M214 184Q222 178 222 160Q222 138 238 138Q254 138 254 160Q254 178 262 184Z',{fill:'y'}); dot(238,190,4); path('M204 148Q198 158 204 168M272 148Q278 158 272 168',{c:'r'}); text(238,216,'they call you',{size:14})
```

::: why
HTTP in its plain form has one shape: the client asks, the server answers, the talk is over. The server cannot start. But a price that changes, a chat, a payment that is confirmed ten minutes later do not wait for a question. You can ask every second, "is it there now?", and most answers will be "no". Each of those questions travels the whole way there and back. So when the shape of the talk is another one, take a tool with that shape.
:::

## Who speaks, how often, who starts | the shape | look at the talk, then choose

| The talk | Tool |
|---|---|
| ask, get an answer | plain HTTP and JSON |
| the server sends news, again and again | server-sent events |
| both speak at any time: chat, games | WebSocket |
| your own services call each other, very often | gRPC |
| many screens, each needs other fields | GraphQL |
| another company tells you that something happened | webhook |

A **WebSocket** starts as an HTTP request with the header `Upgrade: websocket`. After the answer `101 Switching Protocols`, the same TCP connection carries messages in both directions. Go's standard library has no WebSocket, so you need a module for it. Take it only when the client really has much to say: for news in one direction the next tool is smaller.

## One answer that does not end | event stream | the server writes, flushes, writes

**Server-sent events** are plain HTTP. The type of the body is `text/event-stream`, each message has a line that starts with `data:`, and an empty line ends it. A line with `id:` gives the message a number.

```go run type vary hl=2,5-6
h := func(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	rc := http.NewResponseController(w)
	for i, price := range []int{100, 102, 99} {
		fmt.Fprintf(w, "id: %d\ndata: {\"price\": %d}\n\n", i+1, price)
		if err := rc.Flush(); err != nil {
			return // the client is gone
		}
		time.Sleep(50 * time.Millisecond)
	}
}
srv := httptest.NewServer(http.HandlerFunc(h))
defer srv.Close()

resp, err := http.Get(srv.URL)
if err != nil {
	fmt.Println(err)
	return
}
defer resp.Body.Close()
start := time.Now()
for lines := bufio.NewScanner(resp.Body); lines.Scan(); {
	late := time.Since(start).Round(50 * time.Millisecond)
	if data, ok := strings.CutPrefix(lines.Text(), "data: "); ok {
		fmt.Println(late, data)
	}
}
```

Each message arrives when it is written, not at the end. `Flush` pushes it out of the buffer. In a browser, `new EventSource("/prices")` reads such a stream, connects again when the cable was cut, and then sends the header `Last-Event-ID`, so you can go on from there. A server with a `WriteTimeout` would cut a long stream: move the limit forward with `rc.SetWriteDeadline`.

## They call you | webhook | sign the body, check the signature

With a **webhook** the roles are turned round: the payment company is the client and you are the server. Your address is public, so anyone can send "order 7 is paid". The two of you share a secret, and the sender adds an **HMAC**: a checksum of the body and the secret.

```go run hl=9,14
func sign(secret, body string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(body))
	return hex.EncodeToString(mac.Sum(nil))
}

func valid(secret, body, signature string) bool {
	want := sign(secret, body)
	return hmac.Equal([]byte(want), []byte(signature))
}

secret := "only-we-two-know"
body := `{"order": 7, "paid": 500}`
signature := sign(secret, body)
fmt.Println(signature[:16], "...")
fmt.Println(valid(secret, body, signature))
fmt.Println(valid(secret, `{"order": 7, "paid": 5}`, signature))
```

Whoever changes one letter, or does not know the secret, cannot make a fitting signature. `hmac.Equal` takes the same time whether the first or the last letter is wrong, so a stranger cannot guess it letter by letter. Real services also sign the time, so that an old message cannot be sent again next month. And since a webhook may come twice, treat its event id like an [idempotency key](@idempotency).

## The contract as a file | a schema | gRPC calls functions, GraphQL picks fields

With **gRPC**, you write the contract first, in a `.proto` file, and a tool makes the Go types, the client and the server skeleton from it.

```proto
syntax = "proto3";

service Orders {
  rpc GetOrder (GetOrderRequest) returns (Order);
  rpc WatchOrders (WatchRequest) returns (stream Order);
}

message GetOrderRequest { int64 id = 1; }
message WatchRequest {}
message Order {
  int64 id = 1;
  int64 total = 2;
}
```

The numbers of the fields, not their names, travel over the network, as compact bytes. So never give an old number to a new field. This fits between your own services. A browser cannot speak gRPC directly.

With **GraphQL**, the client sends a query such as `{ order(id: 7) { total customer { name } } }` and gets these fields in one trip. That helps when many different screens use one API. The price is on your side: strangers now write queries, so you have to limit how deep and how costly they may be.

::: trap Checking the signature of something else
```go run
sent := []byte(`{"paid":500, "order":7}`)

var v map[string]int
json.Unmarshal(sent, &v)
again, _ := json.Marshal(v)
fmt.Println(string(sent))
fmt.Println(string(again), bytes.Equal(sent, again))
```

If you decode the body and then sign your own encoding of it, the bytes differ and every honest message is refused. Read the raw bytes first with `io.ReadAll`, check **them**, and only then decode.
:::

::: predict Choose the tool
(a) A page shows the progress of an upload that your server is processing. (b) Two people draw on the same board. (c) A shipping company wants to tell you that a parcel has arrived. (d) A phone app loads a list of products.
---
(a) Server-sent events: only the server has news. (b) WebSocket: both send all the time. (c) A webhook: they start, and rarely. (d) Plain HTTP. When you are not sure, begin with plain HTTP. Asking every ten seconds is a good solution for many things.
:::

::: exercise Refuse the forged one
Write a handler for a webhook. It reads at most 64 KB, checks the header `X-Signature`, answers 403 when it does not fit and 204 when it does. Try it with a right and a wrong signature.
---
```go run
func sign(secret string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

secret := "only-we-two-know"
h := func(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
	if err != nil {
		http.Error(w, "too large", http.StatusRequestEntityTooLarge)
		return
	}
	got := []byte(r.Header.Get("X-Signature"))
	if !hmac.Equal(got, []byte(sign(secret, body))) {
		http.Error(w, "bad signature", http.StatusForbidden)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

body := `{"order": 7, "paid": 500}`
for _, sig := range []string{sign(secret, []byte(body)), "abc"} {
	r := httptest.NewRequest("POST", "/hook", strings.NewReader(body))
	r.Header.Set("X-Signature", sig)
	w := httptest.NewRecorder()
	h(w, r)
	fmt.Println(w.Code)
}
```

Answer fast. If there is much to do, save the message and work on it afterwards, because the sender will not wait long and then sends it again.
:::

::: quiz Your page shows live football scores. Viewers only read. What is the smallest tool that does it well?
- [ ] WebSocket
- [ ] gRPC
- [x] Server-sent events
- [ ] A webhook
---
The news flows in one direction, from the server to a browser. That is one long HTTP answer. A WebSocket would work too, but it brings a second protocol for a direction that nobody uses.
:::
