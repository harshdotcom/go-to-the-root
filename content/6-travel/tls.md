---
title: "TLS: private, unchanged, and with the right one"
key: TLS
lead: Between you and the server lie machines that belong to other people. TLS makes sure that they can neither read nor change what passes, and that you really talk to the one whose name you typed.
hook: "The box is locked, so the carrier cannot look inside. And the receiver shows a passport before you hand it over."
roots: trust, distance
links: "tcp: TLS sits on top of a connection and adds a round trip; http-client: why open connections are worth keeping; passwords: they may travel only inside TLS; sessions-tokens: a stolen token is as good as a login; time: certificates end on a date"
terms: "TLS = the protocol that protects a connection, the S in HTTPS; public key = the half of a key pair that everyone may see; private key = the half that never leaves its owner; certificate = a public key and a name, signed by somebody else; certificate authority = an organisation whose signature your system trusts; CA = short for certificate authority"
docs: "RFC 8446: TLS 1.3 | https://www.rfc-editor.org/rfc/rfc8446.html; Package crypto/tls | https://pkg.go.dev/crypto/tls"
---
```scene alt="In the middle a carrier shakes a locked box and cannot open it. On the right Meera, the receiver, holds up a passport with a stamp. On the left Asha looks at it and nods."
ground(204); person(40,202,{who:'asha',look:'r',mood:'happy',say:'It is you.',sx:58}); const c=person(152,202,{who:'dev',look:'r',mood:'sad',pose:'hold',hl:[132,150],hr:[172,150]}); box(128,148,50,32,'',{fill:'y'}); lock(153,166,.85,{fill:'w'}); const m=person(284,202,{who:'meera',look:'l',mood:'happy',pose:'up',hr:[254,106]}); path('M202 64H254V122H202Z',{fill:'b'}); ring(228,82,9,9,{fill:'w'}); text(226,110,'Meera',{size:13,free:true}); ring(206,120,8,8,{fill:'r'}); text(152,72,'?',{size:20})
```

::: why
On its way a packet passes a café's router, several companies and perhaps another country. Each of these machines sees every byte. They could keep it, change it, or answer in place of the real server, and neither end would notice, because plain HTTP is only text. You cannot make the way safe, since it is not yours. So the **contents** must protect themselves, and the other side must be able to prove its name.
:::

## What someone on the way can do | three dangers | read it, change it, pretend to be the server

Here is a carrier in a few lines. It passes everything on and changes one word:

```go run hl=13
shop := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "please pay to account 1234")
	}))
carrier := httptest.NewServer(http.HandlerFunc(
	func(w http.ResponseWriter, r *http.Request) {
		resp, err := http.Get(shop.URL)
		if err != nil {
			return
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		w.Write(bytes.Replace(b, []byte("1234"), []byte("6666"), 1))
	}))

resp, err := http.Get(carrier.URL)
if err != nil {
	fmt.Println(err)
	return
}
defer resp.Body.Close()
io.Copy(os.Stdout, resp.Body)
```

Nothing looks wrong. Against each of the three dangers TLS sets one promise: only the ends can read the data, a change is always noticed, and the server proves who it is.

## A secret made in public | key exchange | both mix the halves and get the same key

To lock a message, both sides need the same key. But how do you agree on a key while somebody listens? Each side makes a pair: a **private** half that stays at home, and a **public** half that is sent. Your private half and their public half give the same result as their private half and your public half.

```go run type
package main

import (
	"crypto/ecdh"
	"crypto/rand"
	"fmt"
)

func main() {
	curve := ecdh.X25519()
	client, _ := curve.GenerateKey(rand.Reader)
	server, _ := curve.GenerateKey(rand.Reader)
	// these two halves travel, and everyone may see them
	a, b := client.PublicKey(), server.PublicKey()

	k1, _ := client.ECDH(b)
	k2, _ := server.ECDH(a)
	fmt.Println(len(k1), "bytes, equal:", string(k1) == string(k2))
}
```

A listener has both public halves, and that is not enough. From this shared secret TLS makes the keys that lock the data. They are new for each connection, so a key that is stolen later does not open what was recorded today.

## A certificate says who it is | certificate | name and public key, signed by one you trust

A locked line to the wrong person is worth nothing. So the server shows a **certificate**: "this public key belongs to shop.test", signed by a **certificate authority**. Your system carries a list of such authorities. The server also signs a piece of the handshake with its private key, because a certificate alone could be copied by anyone.

You can be your own authority. First make its key and certificate, then sign one for the shop:

```go test file=main.go quiet
package main

import (
	"fmt"
	"net/http"
	"time"
)

func hello(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintln(w, "hello over a safe line")
}

func main() {
	srv := &http.Server{
		Addr:              "127.0.0.1:8443",
		Handler:           http.HandlerFunc(hello),
		ReadHeaderTimeout: 5 * time.Second,
	}
	fmt.Println(srv.ListenAndServeTLS("shop.pem", "shop.key"))
}
```

```sh run with=main.go vary
$ openssl req -x509 -newkey ed25519 -nodes -days 90 \
    -subj '/CN=My own CA' -keyout ca.key -out ca.pem 2>/dev/null
$ openssl req -x509 -newkey ed25519 -nodes -days 30 \
    -CA ca.pem -CAkey ca.key -subj '/CN=shop' \
    -addext 'subjectAltName=DNS:shop.test' \
    -addext 'basicConstraints=critical,CA:FALSE' \
    -keyout shop.key -out shop.pem 2>/dev/null
$ go run . 2>/dev/null &
$ get="curl -sS --connect-to ::127.0.0.1:"
$ $get https://shop.test:8443/ 2>&1 | head -1
$ $get --cacert ca.pem https://shop.test:8443/
$ $get --cacert ca.pem https://bank.test:8443/ 2>&1 | head -1
```

The first try fails, because nobody knows my authority. With `--cacert` you say "this one I trust", and it works. The third asks for another name, and the certificate does not fit. (`--connect-to` stands in for [DNS](@dns): whatever the name, go to this machine.)

Real authorities sign in steps: a root that lies in a safe signs a middle one, and that one signs yours. The server sends its own certificate and the middle ones, so that your system can follow the **chain** up to a root that it knows.

## One round trip more | the handshake | TLS 1.3: halves over, certificate back, go

```scene w=640 h=240 alt="Client and server, time runs downwards. The client sends hello with its public half. The server answers with its half, and, already locked, the certificate and a signature. Then the client sends finished and its first request." cap="In TLS 1.3 the client may send its request after one round trip. TCP's own round trip comes before that."
box(40,12,110,30,'client',{fill:'y'}); box(490,12,110,30,'server',{fill:'b'}); line(95,42,95,232,{c:'dim'}); line(545,42,545,232,{c:'dim'}); arrow([99,56],[541,86]); text(300,58,'hello, my public half',{size:14}); arrow([541,100],[99,138]); text(280,102,'my public half',{size:14}); text(396,141,'certificate, signature',{size:14}); lock(302,140,.8); arrow([99,152],[541,182]); text(280,192,'finished, GET /tea',{size:14}); lock(198,191,.8); arrow([541,194],[99,226],{c:'g'}); text(478,229,'the answer',{size:14}); lock(424,228,.8)
```

After the first two messages both sides have the key, so even the certificate is already locked on its way. Go's server and client speak TLS 1.3 and 1.2, and refuse older versions unless you ask for them.

::: trap Switching the check off
A certificate error is annoying, and the first answer on the internet says `curl -k` or `InsecureSkipVerify: true`. The line is still locked then, but you no longer know **who** has the other key. The carrier in the middle needs nothing more. Add your own authority to `RootCAs` in place of that, and find out why the check failed.
:::

::: predict What can the café's router still see?
You open `https://shop.example/tea/7?size=big` in a café. Which of these can the router read: the address of the server, the name `shop.example`, the path, the page?
---
The address, always, because it has to deliver the packets. Usually the name too: the client says it in its first message, before anything is locked, and the DNS question may have been in the open as well. The path, the query, the headers and the page are locked. It also sees when you talk and roughly how much.
:::

::: exercise When does it end?
Certificates have a last day, and a forgotten one takes a whole site down. Write a program that connects to a TLS server and prints the names in the certificate and whether it lasts for another 30 days.
---
```go run
srv := httptest.NewTLSServer(nil)
defer srv.Close()

resp, err := srv.Client().Get(srv.URL)
if err != nil {
	fmt.Println(err)
	return
}
defer resp.Body.Close()
cert := resp.TLS.PeerCertificates[0]
fmt.Println(cert.DNSNames)
fmt.Println(time.Until(cert.NotAfter) > 30*24*time.Hour)
```

`httptest.NewTLSServer` comes with a certificate for tests, and `srv.Client()` trusts it. Run such a check every day for your real sites, and let it warn you.
:::

::: quiz The connection is encrypted, but the certificate was not checked. What do you know?
- [ ] That nobody can read along
- [x] Only that the one at the other end can read it, whoever that is
- [ ] That you talk to the right server
---
You have a private line to somebody. If it is the attacker, they read everything and pass it on. Locking and proving the name belong together.
:::
