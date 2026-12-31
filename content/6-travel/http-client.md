---
title: "HTTP client: ask other servers well"
key: Client
lead: Your server is often a client too. It asks a payment service, a map, another team. Four habits separate a client that works on your laptop from one that works all night.
hook: "If you have ten questions for the same person, you do not hang up and dial again after each one."
roots: distance, failure
links: "context: cancels a call that nobody needs any more; tcp: what a new connection costs; retries: what to do when the call failed; timeouts: how to choose the number; circuit-breakers: when to stop asking"
terms: "connection pool = open connections that wait to be used again; Transport = the part of a client that keeps the connections; keep-alive = leaving a connection open after an answer"
docs: "http.Client | https://pkg.go.dev/net/http#Client; Go 1.27 Release Notes | https://go.dev/doc/go1.27"
---
```scene alt="Zoya sits on the phone with a long list of questions. She ticks off one after the other and keeps the receiver at her ear. The line to Mo stays open."
ground(204); person(58,202,{who:'zoya',look:'r',mood:'happy',hr:[76,106],say:'And number 4?'}); path('M80 96L76 114',{sw:7}); path('M78 116C104 158 204 160 238 118',{c:'g'}); paper(98,152,54,50,'\n'); tick(110,166,5); tick(110,178,5); tick(110,190,5); line(122,166,142,166,{c:'dim'}); line(122,178,144,178,{c:'dim'}); line(122,190,140,190,{c:'dim'}); person(262,202,{who:'mo',look:'l',mood:'calm',hr:[242,106]}); path('M238 96L242 114',{sw:7}); text(166,122,'line stays open',{size:14})
```

::: why
The other server is far away, and it is not yours. Distance makes every new connection cost several round trips before the first useful byte. And whatever is not yours will one day be slow, broken or gone, at the worst moment. A good client saves the distance by keeping connections, and expects the failure by setting limits.
:::

## One client for the whole program | reuse | it keeps open connections in a pool

A `http.Client` has a `Transport`, and that keeps finished connections open for the next request. If you make a new Transport for every call, you throw them away. We count the connections and take the time:

```go run vary hl=22,25
func measure(newEachTime bool) {
	var conns atomic.Int64
	srv := httptest.NewUnstartedServer(http.HandlerFunc(
		func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprint(w, "ok")
		}))
	srv.Config.ConnState = func(c net.Conn, s http.ConnState) {
		if s == http.StateNew {
			conns.Add(1)
		}
	}
	srv.StartTLS()
	defer srv.Close()

	shared := srv.Client()
	tlsConf := shared.Transport.(*http.Transport).TLSClientConfig
	start := time.Now()
	for range 100 {
		c := shared
		var t *http.Transport
		if newEachTime {
			t = &http.Transport{TLSClientConfig: tlsConf.Clone()}
			c = &http.Client{Transport: t}
		}
		resp, err := c.Get(srv.URL)
		if err != nil {
			fmt.Println(err)
			return
		}
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		if t != nil {
			t.CloseIdleConnections()
		}
	}
	fmt.Println(conns.Load(), "connections,", time.Since(start))
}

measure(true)
measure(false)
```

And here the other server is on the same machine. With 50 ms to it and back, a new TLS connection costs at least 100 ms before the request even leaves. A client is safe for many goroutines, so make **one** and hand it to all who need it.

## Close the body, always | resp.Body.Close | an open body holds its connection

The answer's body is a [stream](@streams) from the connection. In HTTP/1.1, as long as it is neither read to the end nor closed, the connection cannot be used for anything else.

```go run hl=10
seen := map[string]bool{}
srv := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		seen[r.RemoteAddr] = true
		fmt.Fprint(w, "ok")
	}))
for range 5 {
	resp, err := http.Get(srv.URL)
	if err == nil {
		_ = resp // and never close resp.Body
	}
}
fmt.Println("connections:", len(seen))
```

Five requests, five connections, and all of them stay open. In a busy server this goes on until the system gives you no more. So write `defer resp.Body.Close()` directly after the check of the error. If you stop reading early, `Close` in Go 1.27 reads a small rest for you, so that the connection can still be used again.

## Set a limit, and look at the status | timeout, status | silence is not an error, and neither is 500

`http.Get` uses a client without a time limit, so it may wait for an answer **for ever**. And a 500 is an answer, so `err` is nil. Check both yourself:

```go run type hl=2,17
func get(ctx context.Context, c *http.Client, url string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 200*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return "", err
	}
	resp, err := c.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("GET %s: %s", req.URL.Path, resp.Status)
	}
	return string(b), nil
}

mux := http.NewServeMux()
mux.HandleFunc("/ok", func(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, "fine")
})
mux.HandleFunc("/slow", func(w http.ResponseWriter, r *http.Request) {
	<-r.Context().Done() // never answers
})
srv := httptest.NewServer(mux)
client := &http.Client{Timeout: 10 * time.Second}
for _, path := range []string{"/ok", "/missing", "/slow"} {
	text, err := get(context.Background(), client, srv.URL+path)
	fmt.Printf("%q %t %v\n", text, errors.Is(err, context.DeadlineExceeded),
		err != nil)
}
```

There are two limits here. The one in the [context](@context) belongs to this call. The `Timeout` in the client is the safety net for calls where somebody forgot. In a handler, pass on `r.Context()`: when your caller has gone, the call to the other server ends as well.

## Do not trust the answer blindly | the answer | limit its size, check its status and type

An answer comes from outside, like a request. The other service can have a bad day and send an HTML page with status 200 where you expect JSON, or a body that never ends. `io.LimitReader` above cuts off at one megabyte. Check the status before you decode, and say in the error which service you called, or you will search for a long time.

::: trap Decoding the error page
```go run hl=8
srv := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
		fmt.Fprint(w, `{"message": "payment service is down"}`)
	}))
resp, err := http.Get(srv.URL)
var pay struct{ Amount int }
decodeErr := json.NewDecoder(resp.Body).Decode(&pay)
resp.Body.Close()
fmt.Println(err, decodeErr, pay.Amount)
```

No error anywhere, and the amount is 0. The message had nothing that fits, so the struct kept its zero values. The status was 502, and nobody looked at it.
:::

::: predict How many connections?
Your program sends 100 requests to one server **at the same time**, with one shared client, over HTTP/1.1. How many connections does it open?
---
Up to 100. In HTTP/1.1 a connection serves one request at a time, so nobody can wait on a busy one. Afterwards the default Transport keeps only 2 idle ones per host and closes the rest. If you do this all the time, raise `MaxIdleConnsPerHost`, or set `MaxConnsPerHost` to be kind to the other side.
:::

::: exercise Get any JSON
Write a generic `getJSON[T any](c *http.Client, url string) (T, error)`. It checks the status, limits the size and closes the body.
---
```go run
func getJSON[T any](c *http.Client, url string) (T, error) {
	var v T
	resp, err := c.Get(url)
	if err != nil {
		return v, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return v, fmt.Errorf("GET %s: %s", url, resp.Status)
	}
	err = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&v)
	return v, err
}

srv := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"name": "green", "cents": 350}`)
	}))
type Tea struct {
	Name  string
	Cents int
}
client := &http.Client{Timeout: 5 * time.Second}
fmt.Println(getJSON[Tea](client, srv.URL))
```

In a real program, add a context as the first parameter.
:::

::: quiz http.Get returned err == nil. What do you know?
- [x] An answer came back, with any status
- [ ] The request was successful
- [ ] The body has been read
---
`err` is about the way there and back: no connection, a time limit, a broken answer. Whether the server was happy, only the status tells you. And the body still has to be read and closed.
:::
