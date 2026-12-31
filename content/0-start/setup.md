---
title: "Set up your machine"
lead: You need Go, an editor and a terminal. The database comes later. Everything here is free.
docs: "Download and install Go | https://go.dev/doc/install; Go in Visual Studio Code | https://code.visualstudio.com/docs/languages/go; PostgreSQL downloads | https://www.postgresql.org/download/"
---
## Go

Download Go from [go.dev/dl](https://go.dev/dl/) and follow the steps for your system. Then open a new terminal and ask for the version:

```sh run
$ go version
```

This course uses Go 1.27. A newer one is fine, because Go promises that old programs go on working.

## An editor

Any editor will do. Visual Studio Code with the extension called "Go" is a common choice: it formats your file when you save it, and marks mistakes while you type.

## A place for your programs

Make one folder for the course, and tell Go that it is a module. The first lessons explain what that means.

```sh plain
$ mkdir go-to-the-root
$ cd go-to-the-root
$ go mod init example.com/course
```

For each program, make a folder inside it with a file called `main.go`, and start it with `go run ./name-of-the-folder`.

Many examples show only the lines that matter. The button **Copy program** gives you the whole file, with `package main` and the imports.

## Later: a database

The branch "State that stays" needs PostgreSQL 16 or newer. If you have Docker, one line is enough:

```sh plain
$ docker run --name course-db -e POSTGRES_PASSWORD=course -p 127.0.0.1:5432:5432 -d postgres:16
```

The `127.0.0.1` keeps this database, with its weak password, closed to other machines.

The Go programs of that branch read the address from `DATABASE_URL`, and they need the driver:

```sh plain
$ export DATABASE_URL='postgres://postgres:course@localhost:5432/postgres'
$ go get github.com/jackc/pgx/v5
```

## How the examples were run

Every block that shows an output was run with {{go}} on Linux, {{examples}} of them, and the page shows what really came out. Three things to know:

- **Blocks marked "not run here"** need something the test machine did not have, such as the internet or Docker.
- **The database examples in Go** talked to a real PostgreSQL 16, but not through the real `pgx` driver, because the test machine could not download Go modules. They ran through a small stand-in driver written for this course. The code you see is what you would write for `pgx`. If a message looks a little different on your machine, that is the likely reason.
- **"Yours will differ"** stands where times, addresses or the order of goroutines change from run to run.
