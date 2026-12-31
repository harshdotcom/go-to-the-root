---
title: "Passwords: keep the proof, not the secret"
key: Password
lead: One day somebody may read your database who should not. If the passwords are in it, they are open everywhere, because people use them twice. So never store them. Store something that can check a password, and that costs a lot to guess.
hook: "The baker keeps the cake, not the recipe. You can compare a cake with it, but you cannot bake backwards."
roots: trust
links: "tls: protects the password on its way to you; benchmarks: here slow is good, and you measure to make it slow enough; rate-limits: stops guessing at your front door; sessions-tokens: after the check, nobody sends the password again"
terms: "hash function = turns any text into a fixed number of bytes, always the same ones, with no way back; salt = random bytes, new for each password, stored next to the hash; work factor = how much computing one guess costs; pbkdf2, argon2id = functions made to hash passwords slowly"
docs: "Password Storage Cheat Sheet, OWASP | https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html; Package crypto/pbkdf2 | https://pkg.go.dev/crypto/pbkdf2; Package argon2 | https://pkg.go.dev/golang.org/x/crypto/argon2"
---
```scene alt="Tara puts a paper with a password into a mill. Flour comes out into a labelled jar. An arrow back from the jar to the paper is crossed out."
ground(204); const p=person(40,202,{who:'tara',look:'r',mood:'happy',hr:[84,124]}); paper(64,84,58,34,'tea42',{size:12.5}); path('M134 78H186L170 112H150Z',{fill:'w'}); box(140,112,40,44,'',{fill:'s'}); path('M180 134H200V122',{}); dot(200,120,4); path('M152 156V166M160 156V166M168 156V166',{c:'dim'}); arrow([124,96],[136,92],{head:7}); path('M140 172H180V204H140Z',{fill:'w'}); path('M142 190Q160 178 178 190V202H142Z',{fill:'y',sw:1.4}); box(226,154,78,50,'9f1c..',{fill:'y',mono:true}); arrow([184,186],[222,182],{}); arrow([262,148],[108,76],{bend:.34,c:'dim',dash:true}); cross(216,72,11); text(262,222,'what you keep',{size:13.5}); text(160,30,'no way back',{size:15})
```

::: why
You have to tell the right person from a wrong one, and you do not know who is asking. The password is something that only one person knows. If you write it down, two know it, and everybody who ever reads your table, your backup or your logs. But you do not need to **know** it. You need to answer one question: is this the same text as last time? For that, a trace of it is enough, if the trace does not lead back.
:::

## Keep a trace, not the text | a one-way hash | check it forwards, no way backwards

A hash function turns the text into bytes that look like chance. The same text always gives the same bytes, and nobody knows a way to calculate back. So you store the hash, and at the next login you hash again and compare.

There is one way around it: **guess**. Take a list of common passwords, hash each one, and look whether it is in the table. That works better than one would like, because an ordinary hash is made to be fast. So two things have to be added.

## Different for each, and slow | salt and work | a new salt for each, many rounds

- A **salt** is a few random bytes, new for each password, stored next to the hash. Two people with the same password now have different hashes, and each one must be guessed alone.
- **Work**: repeat the hash many times. For you it is once for each login. For the guesser it is once for each guess.

Go has a function for this in the standard library, `crypto/pbkdf2`. OWASP, a group that writes guides for secure programs, asks for 600,000 rounds with SHA-256.

```go run type hl=20,21,44
package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"
)

const rounds = 600_000

var enc = base64.RawStdEncoding

func Hash(password string) (string, error) {
	salt := make([]byte, 16)
	rand.Read(salt) // crypto/rand, not math/rand
	key, err := pbkdf2.Key(sha256.New, password, salt, rounds, 32)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("pbkdf2-sha256$%d$%s$%s",
		rounds, enc.EncodeToString(salt), enc.EncodeToString(key)), nil
}

func Check(password, stored string) bool {
	p := strings.Split(stored, "$")
	if len(p) != 4 || p[0] != "pbkdf2-sha256" {
		return false
	}
	n, err1 := strconv.Atoi(p[1])
	salt, err2 := enc.DecodeString(p[2])
	want, err3 := enc.DecodeString(p[3])
	if err1 != nil || err2 != nil || err3 != nil {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, n, 32)
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(got, want) == 1
}

func main() {
	a, _ := Hash("tea with milk")
	b, _ := Hash("tea with milk")
	fmt.Println("same password, same hash:", a == b)
	fmt.Println("begins with", a[:21], "and is", len(a), "letters long")
	fmt.Println(Check("tea with milk", a), Check("tea with milk", b))
	fmt.Println(Check("coffee", a))
}
```

The stored text says which method and how many rounds made it. That way you can raise the number later and still check old ones.

How much does the work change? Measure one guess:

```go run vary
salt := []byte("0123456789abcdef")
start := time.Now()
for i := range 1_000_000 {
	salt[0] = byte(i)
	sha256.Sum256(salt)
}
fast := time.Since(start) / 1_000_000

start = time.Now()
pbkdf2.Key(sha256.New, "tea with milk", salt, 600_000, 32)
slow := time.Since(start)
fmt.Println("one plain SHA-256:", fast)
fmt.Println("one PBKDF2:       ", slow.Round(time.Millisecond))
```

## Compare without telling | constant time | the time must not say how much was right

`==` on two strings may stop at the first difference. Then a longer time means "more of the beginning was right", and somebody who measures can learn from it. `subtle.ConstantTimeCompare` always looks at all bytes.

The login page can also tell too much. "Unknown user" and "wrong password" tell a stranger who has an account. Say "email or password is wrong" for both. And hash something even if there is no such user, or the quick answer will tell it.

## Memory too | argon2id | first choice today: slow, and it needs memory

A graphics card has thousands of small calculators, but not much memory for each. A function that needs time **and** memory takes this advantage away. That is **argon2id**, the first recommendation of OWASP: at least 19 MiB of memory, 2 passes, 1 thread. It is not in Go's standard library, but in the Go team's own module `golang.org/x/crypto`:

```go plain
key := argon2.IDKey([]byte(password), salt, 2, 19*1024, 1, 32)
//                                 passes, KiB, threads, bytes
```

The line with `pbkdf2.Key` changes, and the stored text gets another name and other numbers. Salt and comparing stay the same. If your rules ask for functions with a FIPS approval, OWASP names PBKDF2. Better still, if you can: let a service that does only this take care of logins, or offer passkeys, where no secret is sent at all.

::: trap A fast hash without salt
Many old tables look like this. Two rows with the same hash are two people with the same password, and one guess opens both.

```go run
table := map[string]string{"asha": "tea42", "ravi": "x9!kd", "om": "tea42"}
for _, name := range slices.Sorted(maps.Keys(table)) {
	sum := sha256.Sum256([]byte(table[name]))
	fmt.Printf("%-5s %x...\n", name, sum[:6])
}
```

SHA-256 itself is not broken. It is the wrong tool: it was made to be fast.
:::

::: predict The wrong place
Passwords are stored with argon2id, and everything is right. In the same program, a [middleware](@middleware) writes the body of each failed request into the log, to help with debugging. What is in the log?
---
The passwords, in plain text, with one letter wrong or meant for another site. Log files are read by many people and kept for long. Never log the body of a login, and leave out headers like `Authorization` and `Cookie` as well.
:::

::: exercise Raise the number
You cannot recompute old hashes, because you do not have the passwords. But at a login you have one for a moment. Write `old(stored string, rounds int) bool`, which says that a stored hash was made with fewer rounds. Where do you call it?
---
```go run
func old(stored string, rounds int) bool {
	p := strings.Split(stored, "$")
	if len(p) != 4 {
		return true
	}
	n, err := strconv.Atoi(p[1])
	return err != nil || n < rounds
}

fmt.Println(old("pbkdf2-sha256$310000$c2FsdA$aGFzaA", 600_000))
fmt.Println(old("pbkdf2-sha256$600000$c2FsdA$aGFzaA", 600_000))
```

Call it after a **successful** check. If it says true, hash the password that you have in your hand again, and save the new text.
:::

::: quiz What is the salt for?
- [ ] It must be kept secret, so that nobody can check a password
- [ ] It makes the hash function slower
- [x] It makes equal passwords look different, so each must be guessed alone
---
The salt stands next to the hash, for everybody who has the table to read. It takes away the chance to guess once for all rows. The slowness comes from the rounds.
:::
