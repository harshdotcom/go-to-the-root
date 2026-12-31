---
title: "Why Go, and why the backend with it"
lead: A language alone is a set of tools without a house to build. The backend alone is a set of ideas that you cannot touch. Together, each one explains the other.
docs: "Go FAQ, why Go was created | https://go.dev/doc/faq; Go at Google: Language Design in the Service of Software Engineering | https://go.dev/talks/2012/splash.article"
---
## What a backend engineer really does

Somewhere a program waits for questions. "What is in my basket?" "Has my train left?" It has to answer thousands of people, remember what matters, and go on when something breaks. Writing and looking after such programs is backend engineering.

The names around it can frighten: load balancers, queues, replicas, containers, tokens. But nobody invented them for fun. Each one is an answer to a problem, and the problems come from a handful of facts that do not change. Signals need time. Machines fail. Memory forgets. If you know the fact, you can often work out the tool yourself, and you will still understand the tool that replaces it in five years. That is what "first principles" means here.

## Why Go fits

Go was made at Google for exactly this kind of work: programs on the network, written by many people, over many years. That shaped it:

- **It is small.** The whole language fits in one head. There is mostly one way to write a thing, and a tool that formats it.
- **It becomes one file.** `go build` gives you a program that you copy to a server and start.
- **It can do many things at once.** Goroutines and channels are part of the language, because servers talk to many people at the same time.
- **It has the backend in the box.** A web server, JSON, TLS, tests and measuring tools come with the standard library. In this course you build almost everything with that alone.

Go also leaves things out. You will write `if err != nil` often, and you will not find every convenience that other languages have. Most of the time that is on purpose, and the lessons say when it costs you something.

## What you will be able to do

After the five Go branches you can read and write real Go programs: with types that fit, tests, and work done side by side without races. After the five backend branches you can follow a request from a name in the address bar to a row on a disk and back, build each part of that way, and say what happens when a part breaks. The [last lessons](@capstone) put it together in one service.

You need no experience with either. If you have programmed before, the first branch will be quick.
