---
title: "Sessions and tokens: who was that again?"
key: Session
lead: HTTP forgets you after each request. So after the login you get something to show each time. It is either a number that the server looks up, or a signed note that the server can check without looking anything up.
hook: "A cloakroom ticket means nothing without the list behind the desk. A signed letter can be checked by anyone who knows the signature."
roots: trust, truth
links: "stateless: a token needs no memory, a session needs a shared one; json: the inside of a JWT is JSON; passwords: checked once, then replaced by this; middleware: the place where the cookie is read"
terms: "session = what the server remembers about a login, found by a random id; cookie = a small text that the browser stores and sends back by itself; token = a signed text that carries its own facts; JWT = JSON Web Token, a common form of such a token; HMAC = a signature made with a secret key and a hash; CSRF = another site makes your browser send a request with your cookies"
docs: "JSON Web Token, RFC 7519 | https://www.rfc-editor.org/rfc/rfc7519.html; Session Management Cheat Sheet, OWASP | https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html; http.CrossOriginProtection | https://pkg.go.dev/net/http#CrossOriginProtection"
---
```scene alt="Left, Om shows ticket 7 and Mo looks it up in a list. Right, Zoya shows a letter with a red seal, and Mo looks at the seal with a magnifying glass."
line(160,24,160,212,{c:'dim',dash:true}); ground(204,8,152); ground(204,168,312); const o=person(28,202,{who:'om',look:'r',pose:'give'}); held(o,'7',{w:24}); person(126,202,{who:'mo',look:'l',k:.88,mood:'think',pose:'read'}); paper(78,34,66,52,'6 dev\n7 om',{hl:2,size:12.5}); arrow([110,92],[112,102],{c:'dim',head:0}); text(38,56,'look it up',{size:13.5}); const z=person(190,202,{who:'zoya',look:'r',k:.88,pose:'give'}); paper(216,96,46,58,3); ring(250,146,7,7,{fill:'r'}); person(294,202,{who:'mo',look:'l',k:.88,mood:'happy',hr:[262,136]}); glass(250,146,12); text(238,56,'check the seal',{size:13.5})
```

::: why
Every HTTP request comes alone, and the server does not know that the same person asked a second ago. Sending the [password](@passwords) each time would show the great secret again and again. So you swap it once for a smaller thing: one that is worth something only here, only for a while, and that can be taken back. The one who holds it is you, as far as the server can tell. So it must be hard to guess, hard to steal and hard to change.
:::

## A number that means nothing | session id | random id in a cookie, facts on the server

After the login, the server makes a long random text, saves it with the user, and sends it as a cookie. The text itself says nothing. All facts stay with the server.

```go run type hl=19,22,23,24,25,26
package main

import (
	"crypto/rand"
	"fmt"
	"net/http"
	"net/http/httptest"
	"time"
)

type Session struct {
	User string
	Ends time.Time
}

var sessions = map[string]Session{} // a table in the database, really

func login(w http.ResponseWriter, user string) {
	id := rand.Text() // at least 128 random bits
	sessions[id] = Session{user, time.Now().Add(12 * time.Hour)}
	http.SetCookie(w, &http.Cookie{
		Name: "__Host-session", Value: id, Path: "/",
		MaxAge:   12 * 60 * 60,
		HttpOnly: true,                 // JavaScript cannot read it
		Secure:   true,                 // only over HTTPS
		SameSite: http.SameSiteLaxMode, // not with most foreign requests
	})
}

func who(r *http.Request) (string, bool) {
	c, err := r.Cookie("__Host-session")
	if err != nil {
		return "", false
	}
	s, ok := sessions[c.Value]
	if !ok || time.Now().After(s.Ends) {
		return "", false
	}
	return s.User, true
}

func main() {
	w := httptest.NewRecorder()
	login(w, "asha")
	cookie := w.Result().Cookies()[0]

	r := httptest.NewRequest("GET", "/orders", nil)
	fmt.Println(who(r))
	r.AddCookie(cookie)
	fmt.Println(who(r))

	delete(sessions, cookie.Value) // log out
	fmt.Println(who(r))
}
```

The three flags are three closed doors. `HttpOnly`: a foreign script in your page cannot read the cookie. `Secure`: it never travels in the open. `SameSite`: the browser leaves it out of most requests that other sites start. The `__Host-` in front of the name makes the browser insist on `Secure` and on this one host.

## A note that proves itself | signed token | facts plus a signature nobody can make

The other way needs no table. The server writes the facts into a text, and signs it with a key that only it knows. Later it computes the signature again and compares. This is what a **JWT** is: three parts with dots between them.

```go run hl=18,37
package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

var key = []byte("a long random key, kept outside the code")
var enc = base64.RawURLEncoding

func sign(text string) string {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(text))
	return enc.EncodeToString(m.Sum(nil))
}

type Claims struct {
	Sub string `json:"sub"` // who
	Exp int64  `json:"exp"` // until when, in seconds since 1970
}

func Make(c Claims) string {
	body, _ := json.Marshal(c)
	text := enc.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`)) +
		"." + enc.EncodeToString(body)
	return text + "." + sign(text)
}

func Read(token string, now time.Time) (c Claims, err error) {
	i := strings.LastIndex(token, ".")
	if i < 0 || !hmac.Equal([]byte(sign(token[:i])), []byte(token[i+1:])) {
		return c, errors.New("bad signature")
	}
	_, body, _ := strings.Cut(token[:i], ".")
	raw, err := enc.DecodeString(body)
	if err != nil {
		return c, err
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return c, err
	}
	if now.Unix() >= c.Exp {
		return c, errors.New("too old")
	}
	return c, nil
}

func main() {
	noon := time.Date(2027, 1, 4, 12, 0, 0, 0, time.UTC)
	t := Make(Claims{"asha", noon.Add(15 * time.Minute).Unix()})
	fmt.Println(strings.ReplaceAll(t, ".", "\n."))
	fmt.Println(Read(t, noon))
	fmt.Println(Read(t, noon.Add(time.Hour)))

	mine := enc.EncodeToString([]byte(`{"sub":"admin","exp":9999999999}`))
	p := strings.Split(t, ".")
	fmt.Println(Read(p[0]+"."+mine+"."+p[2], noon))
}
```

Changing the name breaks the signature, and without the key nobody can make a new one. You built it once to see what it is. In a real program, use a well-known library.

## Taking it back | revoke | delete a session now, wait for a token to end

A laptop is stolen, or somebody leaves the company. From now on the old login must be worth nothing.

| | session id | signed token |
|---|---|---|
| each request | one look into a shared store | one calculation, no store |
| log out now | delete the row | valid until `exp` |
| other services can check it | they must ask you | yes, if they have the key |

A list of cancelled tokens is possible, but then you look something up on each request, which the token was meant to avoid. For a website with its own database, begin with sessions. Tokens fit between services, and with a short life: some minutes, not some months. With HMAC, whoever can check a token can also make one, so do not hand out the key freely. Other methods, such as RS256, use a public key for checking.

## The browser helps the wrong one | CSRF | cookies go along; check where it came from

The browser sends cookies **by itself**. So a page on another site can hold a form that points at your bank, and your browser would send it with your cookie. This is **cross-site request forgery**. `SameSite` stops much of it. Since Go 1.25 there is a second lock: browsers say in a header where a request started, and `http.CrossOriginProtection` reads it.

```go run hl=5
mux := http.NewServeMux()
mux.HandleFunc("POST /pay", func(w http.ResponseWriter, r *http.Request) {
	fmt.Fprint(w, "paid")
})
safe := http.NewCrossOriginProtection().Handler(mux)

for _, from := range []string{"same-origin", "cross-site", ""} {
	r := httptest.NewRequest("POST", "/pay", nil)
	if from != "" {
		r.Header.Set("Sec-Fetch-Site", from) // the browser sets this
	}
	w := httptest.NewRecorder()
	safe.ServeHTTP(w, r)
	fmt.Printf("%-12s %d\n", from, w.Code)
}
```

Older browsers do not send this header, so without it Go compares `Origin` with the host. A request with neither, such as one from `curl`, passes: Go takes it for a program, not for a browser that carries somebody's cookies. GET always passes too. So a GET must never change anything, as you know from [safe methods](@safe-methods).

::: trap Signed is not secret
A token is only encoded, not locked. Everybody who holds it can read it.

```go run
part := "eyJzdWIiOiJhc2hhIiwiaWxsbmVzcyI6ImFzdGhtYSJ9"
b, _ := base64.RawURLEncoding.DecodeString(part)
fmt.Println(string(b))
```

Never put something into a token that its owner, or a log file, may not see. A second trap: the first part of a JWT names the method, and the standard knows the method `none`. A server that lets the token choose how it is checked has no check. Fix the method in your code.
:::

::: predict The same number before and after
A site gives every visitor a session id at the first page. After the login, it keeps the same id and marks it as "logged in". Somebody has managed to put an id that they know into Asha's browser, before she logs in. What happens?
---
Asha logs in, and the id that the stranger knows is now a logged-in session. The stranger is Asha. This is **session fixation**. Make a new id at each login, and delete the old one. OWASP asks for this at every change of rights.
:::

::: exercise Log out everywhere
Asha has lost a phone. Write `logoutAll(sessions map[string]string, user string) int`, which removes all sessions of a user and says how many there were. The map goes from the id to the user.
---
```go run
func logoutAll(sessions map[string]string, user string) int {
	before := len(sessions)
	maps.DeleteFunc(sessions, func(id, u string) bool { return u == user })
	return before - len(sessions)
}

sessions := map[string]string{"k3": "asha", "p8": "ravi", "x1": "asha"}
fmt.Println(logoutAll(sessions, "asha"), sessions)
```

In a database it is `delete from sessions where user_id = $1`. Do the same when somebody changes their password.
:::

::: quiz When is a signed token a poor choice?
- [x] When you must be able to end a login at once
- [ ] When several services must know who is asking
- [ ] When the server should not look into a store for each request
---
The last two are what tokens are good at. But a token is valid until its end, because nobody is asked. If "out" must mean "out now", keep the session on your side.
:::
