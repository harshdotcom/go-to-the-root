---
title: "Packages: a shop with a counter"
key: Package
lead: A folder is a package. A capital letter decides what the outside may see. With these two rules you can hide what you want to be free to change.
hook: "Customers see what lies on the counter. The store room behind it can be tidied any day, and nobody notices."
roots: change
links: "interfaces: often the thing that goes on the counter; modules: packages travel between projects in modules; project-layout: which folders a real program has; layers: the parts of a backend import each other in one direction"
terms: "package = all Go files in one folder, compiled together; exported = visible to other packages because the name starts with a capital letter; import path = the text that names a package, the module name and then the folder; internal = a folder name whose packages can be imported only from nearby; init = a function that runs by itself before main"
docs: "How to write Go code | https://go.dev/doc/code; Organizing a Go module | https://go.dev/doc/modules/layout; Package names | https://go.dev/blog/package-names"
---
```scene alt="Om stands at a shop counter with two parcels on it, called Price and Total. Behind a wall, in the store room, stand boxes called tax and round that Om cannot see."
ground(204); person(48,202,{who:'om',look:'r',mood:'happy',pose:'point'}); table(96,204,96,{h:62}); box(100,112,42,30,'Price',{mono:true,size:12.5,fill:'y'}); box(146,112,42,30,'Total',{mono:true,size:12.5,fill:'y'}); path('M206 34V204M212 34V204'); text(262,30,'store room',{size:14,c:'soft'}); line(222,92,310,92); line(222,146,310,146); line(222,200,310,200); box(228,64,36,28,'tax',{mono:true,size:12.5,fill:'s'}); box(264,116,46,30,'round',{mono:true,size:12,fill:'s',r:3}); box(228,170,32,30,'',{fill:'s'}); box(266,160,40,40,'',{fill:'s'}); text(144,88,'shop',{mono:true,size:15}); path('M108 70H180M108 96H180',{c:'dim'})
```

::: why
Whatever other people can see, they will use, and whatever they use you cannot change without breaking them. That is a fact about people, and it holds even if the other people are you in half a year. So a program needs borders: a small front that keeps its promises, and a back that may change any day. In Go this border is the package.
:::

## One folder, one package | folder = package | files in one folder share all names

Every file starts with `package` and a name. All files in a folder have the same one (only test files may differ), and they see each other's names with no import. Here are two files in the folder `shop`:

```go plain file=shop/price.go
package shop

import "fmt"

// Price is an amount in cents.
type Price int

func (p Price) String() string {
	return fmt.Sprintf("%d.%02d", int(p)/100, int(p)%100)
}
```

```go plain file=shop/total.go
package shop

// Total adds the prices and the tax.
func Total(prices []Price) Price {
	var sum Price
	for _, p := range prices {
		sum += p
	}
	return sum + tax(sum)
}

func tax(p Price) Price { return p * 20 / 100 }
```

The program in the folder above imports the package by its **import path**: the name of the [module](@modules) from `go.mod`, then the folder.

```go run type file=main.go with=shop/price.go,shop/total.go
package main

import (
	"fmt"

	"example.com/course/shop"
)

func main() {
	fmt.Println(shop.Total([]shop.Price{350, 1200}))
}
```

`package main` is the special one: it becomes a program that you can run. All others are parts for use in programs.

## The capital letter | Capital = visible | upper case: outside sees it

A name that starts with a capital letter is **exported**: other packages can use it. This holds for functions, types, struct fields, methods, variables and constants. All other names stay in the package.

```go error="not exported by package shop" with=shop/price.go,shop/total.go
package main

import (
	"fmt"

	"example.com/course/shop"
)

func main() {
	fmt.Println(shop.tax(350))
}
```

`go doc` shows a package the way its customers see it. There is no `tax`:

```sh run with=shop/price.go,shop/total.go,main.go
$ go doc ./shop
$ go doc ./shop Total
```

Read that list before you share a package. Every line of it is a promise. The caller always writes the package name too, so choose `shop.Price` and not `shop.ShopPrice`.

## internal: for the family only | internal/ | only the folder around it may import

Sometimes two of your packages share something that strangers should not touch. Put it in a folder called `internal`. It can be imported only by code inside the folder that **contains** `internal`. The `go` command checks this.

```go plain file=shop/internal/rates/rates.go
package rates

const Tax = 20
```

```go error="use of internal package example.com/course/shop/internal/rates not allowed" with=shop/internal/rates/rates.go
package main

import (
	"fmt"

	"example.com/course/shop/internal/rates"
)

func main() {
	fmt.Println(rates.Tax)
}
```

Files under `shop/` may import it. An `internal` folder at the top of your module is open to your whole module and closed to all others. It is a good first home for a package: you can still open it later, and closing is much harder.

## Imports go one way | no circles | what you import never imports you

If `shop` imports `rates`, then `rates` can never import `shop`, not even through others. Without circles there is always an order: first the packages that need nothing, `main` last. In this order they are compiled, and in this order they start:

```go plain file=menu/menu.go
package menu

import "fmt"

var Dishes = load()

func load() []string {
	fmt.Println("1. variables of menu")
	return []string{"soup", "rice"}
}

func init() { fmt.Println("2. init of menu") }
```

```go run with=menu/menu.go
package main

import (
	"fmt"

	"example.com/course/menu"
)

func init() { fmt.Println("3. init of main") }

func main() {
	fmt.Println("4. main:", menu.Dishes)
}
```

A function called `init` runs by itself, after the package's variables are set. Nobody calls it, so a reader does not see it coming. Use it rarely, and never to open files or connections: an ordinary function that returns an error is better.

::: trap Two packages that need each other
```go plain file=order/order.go
package order

import "example.com/course/customer"

type Order struct{ By customer.Customer }
```

```go plain file=customer/customer.go
package customer

import "example.com/course/order"

type Customer struct{ Orders []order.Order }
```

```go error="import cycle not allowed" with=order/order.go,customer/customer.go
package main

import (
	"fmt"

	"example.com/course/order"
)

func main() {
	fmt.Println(order.Order{})
}
```

A circle usually means one of two things. The two packages are really one, so put them together. Or one of them needs only a small ability of the other, so let it define a [small interface](@small-interfaces).
:::

::: predict What does the outside see?
`type Account struct { Owner string; balance int }` is in package `bank`, with a method `Balance() int`. What can `main` do with the balance?
---
Read it, through the method, but not write to the field. The type and `Owner` are exported, and `balance` is not. This is the usual way in Go to say "you may look, and only we may change it". In the package `bank` itself, all code can still change the field.
:::

::: exercise Find a better name
A project has a package `util` with `util.FormatPrice`, `util.ParseDate` and `util.SendMail`. What is wrong with it, and what would you do?
---
The name `util` says nothing about what is inside, so everything lands there, and in the end everything imports it. Name packages after what they **provide**. `FormatPrice` belongs next to the type, as `Price.String`. `ParseDate` can be a small function where it is used, or `date.Parse`. `SendMail` becomes `mail.Send`.
:::

::: quiz Why does Go make you choose a capital letter for `Total`?
- [ ] Because functions with a result need one
- [ ] It is only a habit, and the compiler does not care
- [x] So that other packages can use it
---
The first letter is the border, and the compiler enforces it. `total` would work inside the package `shop` and nowhere else.
:::
