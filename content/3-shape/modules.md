---
title: "Modules: use other people's code"
key: Module
lead: A module is a set of packages with a name and a version. The file go.mod says exactly what your program needs, so that it builds the same way tomorrow and on another machine.
hook: "Two kitchens, one list that names the exact jar: the same soup."
roots: change, trust
links: "packages: a module is a tree of them; releases: your own program gets versions too; versioning: an API makes the same promise as a version number; containers: a build in a container starts from go.mod and go.sum"
terms: "module = packages that are released together under one version; go.mod = the file that names the module and lists what it needs; semantic version = vMAJOR.MINOR.PATCH, where each number says how much may have changed; minimal version selection = Go's rule to use the highest version that some module asks for, and nothing newer; go.sum = a file with a fingerprint of each version that you use; dependency = code from another module that yours needs"
docs: "Go modules reference | https://go.dev/ref/mod; Managing dependencies | https://go.dev/doc/modules/managing-dependencies; Module version numbering | https://go.dev/doc/modules/version-numbers"
---
```scene alt="Zoya and Dev stand in two kitchens. Each holds the same list, and on each table stands the same jar with the label v1.4.2."
ground(204); line(160,44,160,204,{c:'dim',dash:true}); const side=(x,who,l)=>{person(x,202,{who,look:l,mood:'happy',pose:'read'})}; side(42,'zoya','r'); side(278,'dev','l'); paper(65,104,30,46,3); paper(225,104,30,46,3); table(92,204,60,{h:40}); table(168,204,60,{h:40}); const jar=x=>{box(x,132,40,32,'v1.4.2',{size:12,mono:true,fill:'y',w:40}); path(`M${x+5} 132V125H${x+35}V132`,{fill:'w'})}; const j=x=>{path(`M${x+6} 124H${x+40}V116H${x+6}Z`,{fill:'s'}); box(x-3,124,52,40,'v1.4.2',{size:12.5,mono:true,fill:'y'})}; j(99); j(175); text(160,28,'=',{size:22})
```

::: why
Sooner or later you use code that someone else wrote and goes on changing. If your program took "the newest one" each time it is built, it could break on a day when you changed nothing. So the exact version must be written down, next to your code. And since that code comes over a network from a stranger, you also need a way to notice if it is not the code you had yesterday.
:::

## go.mod names what you need | go.mod | my name, my Go, what I need

`go mod init` makes this file at the top of a project. The lines with `require` are written by the tools:

```mod
module example.com/bakery

go 1.27

require (
	github.com/google/uuid v1.6.0
	golang.org/x/sync v0.10.0
)
```

- `module` is the first part of every [import path](@packages) in the project. If you publish it, it is also the address where it is found.
- `go` is the lowest Go version that it needs. It also decides which language features you may use.
- `require` names other modules, each with the lowest version that will do.

You import a package first and then fetch its module. If you forget the second step, Go tells you what to type:

```go plain type file=main.go
package main

import (
	"fmt"

	"github.com/google/uuid"
)

func main() { fmt.Println(uuid.New()) }
```

```sh run with=main.go env="GOFLAGS=" exit=1
$ go build
```

These commands need the internet:

```sh plain
$ go get github.com/google/uuid          # newest release, or raise it
$ go get github.com/google/uuid@v1.6.0   # this one exactly
$ go get github.com/google/uuid@none     # remove it
$ go list -m -u all                      # what do I use, is there newer?
$ go mod tidy                            # make go.mod fit the imports
```

Run `go mod tidy` before you commit. It adds what is missing and removes what no file imports.

## A version is a promise | v1.4.2 | break . add . repair

`v1.4.2` is a **semantic version**. The three numbers say how careful you have to be:

| Number | goes up when | Can you update? |
|---|---|---|
| major, `v1` | something old no longer works | read first, then change your code |
| minor, `4` | something new was added | yes, old code goes on working |
| patch, `2` | a fault was repaired | yes |

`v0.x` promises nothing yet. And it is a promise by people, not a proof: run your [tests](@testing) after an update.

From version 2 on, the major version is part of the name: `example.com/paint/v2`. For Go, v1 and v2 are two different modules, and one program can hold both.

## Enough, not newest | the highest minimum | what someone asks for, never newer

You need `paint` and `frame`, and both of them need `wood`. Which `wood` do you get? In this run, the three modules are small folders on the same machine.

```sh run setup="mkdir paint frame wood; printf 'module example.com/shop\n\ngo 1.27\n\nrequire (\n\texample.com/paint v1.0.0\n\texample.com/frame v1.0.0\n)\n' > go.mod; printf 'module example.com/paint\n\ngo 1.27\n\nrequire example.com/wood v1.2.0\n' > paint/go.mod; printf 'module example.com/frame\n\ngo 1.27\n\nrequire example.com/wood v1.4.0\n' > frame/go.mod; printf 'module example.com/wood\n\ngo 1.27\n' > wood/go.mod; go mod edit -replace=example.com/paint=./paint -replace=example.com/frame=./frame -replace=example.com/wood=./wood"
$ grep wood paint/go.mod frame/go.mod
$ go list -m -f '{{.Path}} {{.Version}}' all
```

`paint` is content with `v1.2.0` or later, `frame` needs at least `v1.4.0`. Go takes the **highest of the asked versions**: `v1.4.0`. That is enough for both. If `v1.9.0` came out this morning, nothing happens, because nobody asked for it.

This rule is called **minimal version selection**. The same `go.mod` files give the same answer every day, and a new version arrives only when you type `go get`.

## A fingerprint for each version | go.sum | other bytes, other sum: stop

Next to `go.mod` lies `go.sum`. For each version it holds a hash, a short fingerprint of the content. If a download does not match, the `go` command stops with a security error. Commit both files.

By default your computer does not ask the author's server first. It asks `proxy.golang.org`, a service run by Google that keeps copies, normally even after the author has deleted a version. When a version is new to you, its fingerprint is compared with a public list, `sum.golang.org`. So everybody in the world gets the same bytes for `v1.4.2`, or an error. For private code, set the variable `GOPRIVATE`, and neither service is asked.

::: trap A tool that only you have
A teammate builds your project and a code generator is missing, or a different version of it writes different files. Tools are dependencies too. Since Go 1.24 they can stand in `go.mod`:

```sh plain
$ go get -tool golang.org/x/tools/cmd/stringer
$ go tool stringer -type=Color
```

The first line adds a `tool` line and the version. After that, `go tool stringer` runs the same version for everyone.
:::

::: predict Which version?
Your `go.mod` asks for `wood v1.3.0`. `paint`, which you also use, asks for `wood v1.2.0`. The newest is `v1.9.0`. What is built?
---
`v1.3.0`. It is the highest that anyone asks for. `paint` gets something newer than it asked for, which is fine because a minor version only adds. If `paint` breaks with it, its or `wood`'s author broke the promise of the numbers.
:::

::: exercise Before you add a module
You need to pad a text with zeros on the left. You find a module that does it, with 4 other modules in its `go.mod`. Write down three questions to ask before `go get`, and say what you would do here.
---
Good questions: Can the standard library do it? How much code comes in, and who looks after it? What do I do when it is no longer looked after?

Here the answer is to write nothing and import nothing:

```go run
fmt.Printf("%05d\n", 42)
```

Every module you add is code that runs with all the rights of your program. Take one when it saves you real work, such as a database driver.
:::

::: quiz A library you use publishes a new version tonight. What does your build do tomorrow?
- [x] The same as today
- [ ] It uses the new version, if only the patch number changed
- [ ] It fails until you run `go mod tidy`
---
The versions in `go.mod` are lower limits, and Go never picks one that nobody asked for. You decide when to update, with `go get`.
:::
