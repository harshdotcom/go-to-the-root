---
title: "Permissions: may you do this, to this?"
key: Permission
lead: Knowing who somebody is does not say what they may do. The check needs three things, the person, the action and the object. It belongs on the server, on every path to the data.
hook: "Your hotel card opens the front door and your own room. That you are a guest does not open room 12."
roots: trust
links: "sessions-tokens: answers the question before this one; interfaces: one Can function behind one interface keeps the rules in one place; status-codes: 401, 403 and 404 mean different things here; testing: a table of who may do what is a perfect test table"
terms: "authentication = finding out who you are; authorization = deciding what you may do; broken object level authorization = the server checks that you are logged in, but not whether this object is yours; deny by default = what no rule allows is forbidden"
docs: "API1:2023 Broken Object Level Authorization, OWASP | https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/"
---
```scene alt="Ravi with a key card for room 11 stands between two hotel doors. Door 11 is open, and door 12 stays closed with a lock."
ground(204); door(58,204,{open:true,label:'11'}); door(262,204,{label:'12'}); lock(262,150,1); const p=person(150,202,{who:'ravi',look:'l',mood:'happy',pose:'give'}); held(p,'11',{w:32}); tick(58,58,9); cross(262,66,9); text(158,38,'a guest, with one room',{size:15})
```

::: why
A server gets a request: "show order 1002". It comes from a stranger, even if the stranger has logged in. The number in it was chosen by the client, and anyone can type another one. Your page may show no button for it, but nobody has to use your page. So the server cannot believe that a person only asks for what is theirs. It must look at the object itself, each time, before it hands anything out.
:::

## Two questions, two answers | who, then may | 401: who are you? 403: I know, and no

- **Authentication**: who are you? The [session](@sessions-tokens) answers it. If there is none, the answer is `401`.
- **Authorization**: may you do this? The rules answer it. If not, the answer is `403`.

They are different questions, and the first is asked once at the door, in a [middleware](@middleware). The second needs the object, so it can only be asked deeper inside, where the object is known. This is why it is forgotten so often.

## Look at the object | object level | is this one yours? check it, every time

The following server knows who is asking. It still gives Ravi's order to Asha.

```go run type hl=19
type Order struct {
	ID    string
	Owner string
	Item  string
}

type Orders map[string]Order

func (all Orders) Broken(user, id string) (int, string) {
	o, ok := all[id]
	if !ok {
		return 404, ""
	}
	return 200, o.Item
}

func (all Orders) Fixed(user, id string) (int, string) {
	o, ok := all[id]
	if !ok || o.Owner != user {
		return 404, "" // the same answer for "not there" and "not yours"
	}
	return 200, o.Item
}

orders := Orders{
	"1001": {"1001", "asha", "tea"},
	"1002": {"1002", "ravi", "medicine"},
}
fmt.Println(orders.Broken("asha", "1001"))
fmt.Println(orders.Broken("asha", "1002"))
fmt.Println(orders.Fixed("asha", "1002"))
```

OWASP puts this mistake in first place on its list for APIs: **broken object level authorization**. No clever trick is needed to use it. One changes a number in the address.

`404` and not `403`, because `403` would tell Asha that order 1002 exists. If the order is in a database, let the question itself carry the owner. Then there is no row to forget about:

```sql run
create table orders (id int primary key, owner text, item text);
insert into orders values (1001, 'asha', 'tea'), (1002, 'ravi', 'medicine');

select item from orders where id = 1002 and owner = 'asha';
```

## One place for the rules | deny by default | what no rule allows is forbidden

Rules grow: the owner may see and cancel, the support team may see, an admin may do both. If each handler writes its own `if`, one of them will be wrong. Put them into one function, and let its last line say no.

```go run hl=21
type User struct {
	Name string
	Role string
}

type Order struct {
	Owner string
	Sent  bool
}

func Can(u User, action string, o Order) bool {
	switch {
	case u.Role == "admin" && (action == "see" || action == "cancel"):
		return true
	case action == "see" && (u.Name == o.Owner || u.Role == "support"):
		return true
	case action == "cancel" && u.Name == o.Owner && !o.Sent:
		return true
	}
	// a new action, a new role, a typing mistake: all end here
	return false
}

asha, dev := User{"asha", "customer"}, User{"dev", "support"}
o := Order{Owner: "asha"}
fmt.Println("asha cancel:", Can(asha, "cancel", o))
fmt.Println("dev see:    ", Can(dev, "see", o))
fmt.Println("dev cancel: ", Can(dev, "cancel", o))
fmt.Println("asha delete:", Can(asha, "delete", o))
```

Nobody wrote a rule about "delete", so it is forbidden. The other way round, with a list of what is **not** allowed, each new action would be open until somebody remembers it.

## On the server, every time | every path | a hidden button is not a lock

- A button that is not shown is good manners. The request behind it can be sent with [one line of curl](@http-by-hand).
- The list, the export, the search and the picture of the order are also paths to the order. Each needs the check.
- Rights change. If the role is written in a token, a person keeps it until the token ends. Read the role from your own store for anything important.
- Give each program only what it needs, too. The user that your server uses in the database does not need the right to drop tables.

::: trap The field that was not in the form
A profile page sends a name. The handler decodes the JSON straight into the struct that it saves.

```go run hl=8
type User struct {
	Name string `json:"name"`
	Role string `json:"role"`
}

u := User{Name: "asha", Role: "customer"}
body := `{"name": "Asha", "role": "admin"}`
json.Unmarshal([]byte(body), &u)
fmt.Printf("%+v\n", u)
```

Asha has made herself an admin. The form never had such a field, but the client writes the request. Decode into a type of its own that holds only what a client may change, and copy those fields.
:::

::: predict A number that nobody can guess
A team replaces the order numbers with long random ids. "Now nobody can find the order of somebody else, so we do not need the check." What do you say?
---
Random ids are a good second line, and OWASP recommends them too. But ids are not secrets. They stand in addresses, in logs, in mails that are passed on, on a shared screen. When one gets out, there is nothing behind it. Keep the ids **and** the check.
:::

::: exercise A table of rights
Test `Can` with a table: for each line a user, an action, an order and the expected answer. Add a line that proves that an order which was already sent cannot be cancelled by its owner.
---
```go plain file=can.go
package main

type User struct{ Name, Role string }

type Order struct {
	Owner string
	Sent  bool
}

func Can(u User, action string, o Order) bool {
	switch {
	case action == "see" && (u.Name == o.Owner || u.Role == "support"):
		return true
	case action == "cancel" && u.Name == o.Owner && !o.Sent:
		return true
	}
	return false
}
```

```go test with=can.go args="-v"
func TestCan(t *testing.T) {
	asha, ravi := User{"asha", "customer"}, User{"ravi", "customer"}
	dev := User{"dev", "support"}
	open, sent := Order{"asha", false}, Order{"asha", true}
	for _, c := range []struct {
		u      User
		action string
		o      Order
		want   bool
	}{
		{asha, "see", open, true},
		{asha, "cancel", open, true},
		{asha, "cancel", sent, false},
		{ravi, "see", open, false},
		{dev, "see", open, true},
		{dev, "cancel", open, false},
		{asha, "", open, false},
	} {
		if got := Can(c.u, c.action, c.o); got != c.want {
			t.Errorf("%s %q %+v: got %v", c.u.Name, c.action, c.o, got)
		}
	}
}
```

The lines that expect `false` are the important ones. A function that always says yes would pass all the others.
:::

::: quiz A logged-in user opens /orders/1002, which belongs to somebody else. Who has to notice?
- [ ] The login page, because it knows the user
- [ ] The browser, because it should not show the link
- [x] The code that loads the order, because only there both the user and the order are known
---
The login knows the person but not the order. The browser belongs to the client and does what the client wants. Where user and object meet, the question can be asked.
:::
