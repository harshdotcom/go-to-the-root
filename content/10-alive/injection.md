---
title: "Injection: when data turns into a command"
key: Injection
lead: A query, a web page, a command line and a file path are texts that a program reads. If you glue a stranger's words into such a text, the stranger writes part of your program. Keep the words and the command apart.
hook: "The host asks for a name and gets 'Bob. All out!' Read aloud as it stands, half of the name turns into an order."
roots: trust, bytes
links: "strings: a text does not know which part of it is data; go-and-sql: the placeholders you have used all along; validation: checks the meaning, but does not replace this; http-by-hand: a header is text with borders too"
terms: "injection = input that a program reads as part of a command; placeholder = a mark like $1 in a query, whose value is sent separately; escaping = writing a sign so that it counts as a letter and not as syntax; XSS = cross-site scripting, a stranger's script runs in your page; path traversal = leaving the folder with ../"
docs: "Avoiding SQL injection risk | https://go.dev/doc/database/sql-injection; Traversal-resistant file APIs | https://go.dev/blog/osroot; Package html/template | https://pkg.go.dev/html/template"
---
```scene alt="Kabir says that the name is: Bob. All out! Mo reads the card aloud as it is, welcome Bob, all out, and two guests run away."
ground(204); person(42,202,{who:'kabir',look:'r',mood:'happy',pose:'hips',say:'I am "Bob.\nAll out!"'}); const m=person(150,202,{who:'mo',look:'r',pose:'hold',mood:'calm',say:'Welcome Bob.\nAll out!',sx:206}); paper(160,124,78,50,'Bob.\nAll out!'); person(266,202,{who:'zoya',look:'r',run:true,k:.62,mood:'oh'}); person(296,202,{who:'dev',look:'r',run:true,k:.62,mood:'oh'})
```

::: why
For a computer, a command and a name are the same thing: [bytes](@strings). Which bytes are orders and which are only content is decided by the program that reads them, and it decides by signs such as quotes, brackets and spaces. A stranger can type those signs too. If you build the command and the content into **one** text, the reader has no way to know where your words end and the stranger's begin. So the two must travel separately, or the signs must be made harmless for exactly this reader.
:::

## A name that is a query | SQL | send the query and the values apart

Here is a search on our own little table, built the wrong way and the right way. The "name" contains a quote, and the quote ends the text inside the query.

```go run type hl=31,34
package main

import (
	"database/sql"
	"fmt"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func names(db *sql.DB, query string, args ...any) (out []string) {
	rows, err := db.Query(query, args...)
	if err != nil {
		return []string{err.Error()}
	}
	defer rows.Close()
	for rows.Next() {
		var n string
		rows.Scan(&n)
		out = append(out, n)
	}
	return out
}

func main() {
	db, _ := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	defer db.Close()
	db.Exec("create table people (name text)")
	db.Exec("insert into people values ('asha'), ('ravi'), ('om')")
	for _, name := range []string{"asha", "x' or '1'='1"} {
		wrong := "select name from people where name = '" + name + "'"
		fmt.Println(wrong)
		fmt.Println("  glued:      ", names(db, wrong))
		right := "select name from people where name = $1"
		fmt.Println("  with a $1:  ", names(db, right, name))
	}
}
```

The second name turned a question about one person into a list of everybody. With `$1`, the query and the value travel to the database as two things. The database has already read the query when it looks at the value, so the value can never become a part of it. There is nobody in the table who is called `x' or '1'='1`, and that is the honest answer.

## A comment that is a script | HTML | html/template makes signs harmless

A visitor writes a comment. If you put it into the page as it is, the browsers of all other readers run it as part of **your** site. This is called cross-site scripting, or XSS.

```go run
comment := `<script>alert("hello")</script>`
fmt.Println("glued: <p>" + comment + "</p>")

page := template.Must(template.New("").Parse(
	"<p>{{.}}</p>\n<a href=\"/find?q={{.}}\">again</a>\n"))
page.Execute(os.Stdout, comment)
```

A page has no `$1`, so here the signs are made harmless. This is **escaping**: `<` becomes `&lt;`, and the browser shows the sign and does not obey it. Look at the two lines: inside the address the same comment is written in another way. `html/template` knows in which place it stands. `text/template` does not, so never use that one for web pages.

## A file name that is a command | commands | pass arguments, never a shell line

A shell reads a line and gives a meaning to `;`, `|` and `$`. `exec.Command` starts a program **without** a shell, and each argument arrives as it is.

```go run
name := "photo.png; echo I am a second command"

glued, _ := exec.Command("sh", "-c", "echo size of "+name).Output()
fmt.Printf("shell:\n%s", glued)

apart, _ := exec.Command("echo", "size of", name).Output()
fmt.Printf("arguments:\n%s", apart)
```

One danger is left: a name that starts with `-` may be read as an option by the program. Many programs accept `--`, which means "no more options after this".

## A path that climbs out | paths | os.Root cannot leave its folder

A server gives out files from one folder, and the name comes from the request. Two dots mean "one folder up".

```go run hl=11
dir, _ := os.MkdirTemp("", "shop")
defer os.RemoveAll(dir)
os.Mkdir(dir+"/pictures", 0o755)
os.WriteFile(dir+"/pictures/tea.txt", []byte("a cup"), 0o644)
os.WriteFile(dir+"/secret.txt", []byte("the key"), 0o644)

root, _ := os.OpenRoot(dir + "/pictures")
defer root.Close()
for _, name := range []string{"tea.txt", "../secret.txt"} {
	glued, _ := os.ReadFile(dir + "/pictures/" + name)
	safe, err := root.ReadFile(name)
	fmt.Printf("%s\n  glued: %q\n  root:  %q %v\n", name, glued, safe, err)
}
```

`os.Root` refuses every path that leaves the folder, also through a symbolic link. It came with Go 1.24, and its `ReadFile` with 1.25. Better still is not to use names from strangers at all: save the upload under a random name, and keep the original name in the database.

::: trap Names of columns
A placeholder can stand only for a **value**. The name of a table or a column is a part of the query, so `order by $1` does not sort by the column you mean. People then go back to gluing. Do not. Choose the name from your own list, as in the exercise.
:::

::: predict I replace the quotes myself
A colleague writes `strings.ReplaceAll(name, "'", "''")` before gluing, "so quotes are harmless". What about this query, where the id comes from the address of the page: `"select * from orders where id = " + id`?
---
There are no quotes around a number, so `1 or 1=1` needs none and passes unchanged. Escaping by hand has to be right for each place and each database, and one forgotten place is enough. A placeholder is right everywhere, for less work.
:::

::: exercise Sort by what?
The address has `?sort=price`. Write `orderBy(sort string) string` that returns a safe piece of SQL for "price", "name" and "newest", and sorts by name for everything else.
---
```go run
func orderBy(sort string) string {
	switch sort {
	case "price":
		return "order by price"
	case "newest":
		return "order by created_at desc"
	}
	return "order by name"
}

fmt.Println(orderBy("price"))
fmt.Println(orderBy("price; drop table orders"))
```

No letter of the input reaches the query. It only chooses between texts that you wrote yourself.
:::

::: quiz Why is a placeholder safe?
- [ ] It removes all dangerous letters from the value
- [x] The value travels separately and is never read as part of the query
- [ ] It checks that the value is a real name
---
Nothing is removed: a person who is called O'Brien keeps the quote. The database has understood the query before it looks at the value.
:::
