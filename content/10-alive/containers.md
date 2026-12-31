---
title: "Containers: a process with walls"
key: Container
lead: A container is not a small computer. It is an ordinary process that the system shows a smaller world, with a limit on what it may use. The image is the folder of files that it finds there.
hook: "A horse with blinkers stands on the same road as the others. It sees only its own part of it."
roots: bytes, trust
links: "scheduler: how many goroutines really run at once depends on the limit; garbage-collector: must know how much memory there is; go-tool: one static file is all that the image needs; graceful-shutdown: the first process gets the signal"
terms: "container = a process with its own view of the system and its own limits; namespace = the part of Linux that gives a process its own view; cgroup = the part of Linux that limits what a group of processes may use; image = the files that a container starts with, in layers; static binary = a program that needs no libraries from the system"
docs: "namespaces(7) | https://man7.org/linux/man-pages/man7/namespaces.7.html; Container-aware GOMAXPROCS | https://go.dev/blog/container-aware-gomaxprocs; Multi-stage builds, Docker | https://docs.docker.com/build/building/multi-stage/"
---
```scene alt="Three figures stand on one floor. The one in the middle stands inside three thin walls and thinks: I am alone here."
ground(204); person(42,202,{who:'dev',look:'r',mood:'calm'}); person(282,202,{who:'tara',look:'l',mood:'happy'}); person(162,202,{who:'mo',mood:'happy'}); line(108,68,108,204,{sw:4}); line(216,68,216,204,{sw:4}); thought(106,8,118,46,'I am alone',[162,72]); text(162,222,'one floor for all: the same system',{size:14,c:'soft'})
```

::: why
"It works on my laptop" means that the program needs something that the laptop has and the server has not: a file, a library, another version. So send the program **together** with everything that it needs. And if several programs share one machine, none of them should see the files of the others, take their ports or eat all the memory. You could give each one a computer of its own, but a whole computer is a lot for one process. It is enough if each process **believes** that it has one.
:::

## The process sees less | namespaces | same system, a smaller view

Linux can start a process with its own view of a part of the system. This is a **namespace**. There are several kinds: for process numbers, for the network, for mounted files, for the name of the machine, and more. Try it without any container program. You need Linux and root rights for this:

```sh run vary
$ echo "my number outside: $$"
$ unshare --pid --fork --mount-proc sh -c 'echo $$; ps -o pid,comm -e'
$ unshare --uts sh -c 'hostname shop; hostname'
$ test "$(uname -r)" = "$(unshare --uts uname -r)" && echo same kernel
```

Inside, the shell is process number 1 and sees only itself and its children. It gave the machine a new name, and nobody outside noticed. The last line shows what a container is **not**: there is no second system. All containers on a machine share its **kernel**, the core of the operating system. That is why they start so fast, and also why the walls are thinner than those of a virtual machine, which brings its own kernel.

## The process gets less | cgroups | a ceiling for memory and processor

The second part of the wall is the limit. A **cgroup** says how much a group of processes may use.

- **Processor**: if the limit is reached, the process has to pause until the next period. It gets slow, and nobody tells it why.
- **Memory**: if the limit is reached and nothing can be freed, the kernel kills the process. In Go you see no panic and no message. The exit code is 137, which is 128 + 9, the number of SIGKILL.

Go has to know the limit to behave well. How many goroutines may run at the same instant is `GOMAXPROCS`. Since Go 1.25 it follows the processor limit of the cgroup, if your `go.mod` says 1.25 or newer. Here we allow a program only one processor, in a similar way:

```go plain file=main.go
package main

import (
	"fmt"
	"runtime"
)

func main() {
	fmt.Println("goroutines at the same instant:", runtime.GOMAXPROCS(0))
}
```

```sh run with=main.go vary
$ go build -o cpus .
$ ./cpus
$ taskset -c 0 ./cpus
$ GOMAXPROCS=3 ./cpus
```

For the memory, Go does not read the limit by itself. Set the variable `GOMEMLIMIT` to a little less than the limit, for example `GOMEMLIMIT=450MiB` for 512. Then the [garbage collector](@garbage-collector) works harder when it gets close, and the kernel has less reason to come. It is a soft limit: a program that really holds more data still grows past it and is killed.

## The files it finds | a small image | build in one stage, ship only the binary

An **image** is the folder that the container sees as its whole disk. Most programs need a language, libraries and tools in there. A Go program can be one single file, if you build it without the C libraries of the system:

```go plain file=shop.go
package main

import (
	"fmt"
	"net/http"
)

func main() {
	http.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "open")
	})
	fmt.Println(http.ListenAndServe(":8080", nil))
}
```

```sh run with=shop.go vary
$ CGO_ENABLED=0 go build -trimpath -o shop .
$ ldd shop; ls -lh shop | awk '{print $5}'
```

`ldd` lists the libraries that a program needs, and there are none. So the image can start from nothing. This Dockerfile was not run for this lesson, because the checking machine has no Docker service:

```docker
FROM golang:1.27 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -o /shop .

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /shop /shop
USER 65532
ENTRYPOINT ["/shop"]
```

The first stage has the whole Go toolchain. The second one, `scratch`, is empty, and gets two files: the program, and the list of authorities that it needs to check [TLS](@tls) certificates. `go.mod` is copied before the rest, so the downloads are done again only when it changes. (A module without dependencies has no `go.sum`; leave it out then.) `USER` makes sure that the program does not run as root. No shell, no tools: a stranger who gets in finds little to work with.

## The same image everywhere | config from outside | no secret inside, settings at the start

Build once, and run this same image for testing and for real. What differs comes from outside, as environment variables or files, when the container starts.

A secret must never go into the image. An image is made of **layers**, one for each step, and a layer is never changed afterwards. If one step copies a password file in and the next one deletes it, the file is still there in the lower layer, and everybody who has the image can take it out. Put `.env` and `.git` into the file `.dockerignore`, so that `COPY . .` does not pick them up.

::: trap The shell in between
`ENTRYPOINT /shop`, without the brackets, looks shorter. It means: start a shell, which then starts the program. In `scratch` there is no shell, so it does not start at all. In a larger image it starts, but the Docker documentation warns that the program is then not process number 1 and does not get the signal from `docker stop`. Your [graceful shutdown](@graceful-shutdown) never happens, and after some seconds it is killed. Write the brackets.
:::

::: predict The file that was there yesterday
A program in a container saves pictures to `/data/pictures`. The container is replaced by a new version of the image. Where are the pictures?
---
Gone. What a container writes goes into a thin layer of its own, and that layer is thrown away with the container. Things that must stay need a place outside: a database, a file store, or a volume, which is a folder from outside that is mounted into the container. This is the lesson about [state](@stateless) once more.
:::

::: exercise Stop early if something is missing
A program without its database address should not start and fail an hour later. Write `config(get func(string) string) (Config, error)`. It reads `DATABASE_URL`, which is needed, and `PORT`, which is 8080 if nobody sets it. Pass the function in, so that a test needs no real environment.
---
```go run
type Config struct {
	Database string
	Port     int
}

func config(get func(string) string) (Config, error) {
	c := Config{Database: get("DATABASE_URL"), Port: 8080}
	if c.Database == "" {
		return c, errors.New("DATABASE_URL is missing")
	}
	if s := get("PORT"); s != "" {
		p, err := strconv.Atoi(s)
		if err != nil {
			return c, fmt.Errorf("PORT: %w", err)
		}
		c.Port = p
	}
	return c, nil
}

from := func(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}
fmt.Println(config(from(nil)))
fmt.Println(config(from(map[string]string{"DATABASE_URL": "db"})))
fmt.Println(config(from(map[string]string{
	"DATABASE_URL": "db", "PORT": "eighty"})))
```

In `main`, call it with `os.Getenv`. Never print the whole config in a log: the address of a database often has a password in it.
:::

::: quiz What is a container on Linux?
- [ ] A small computer with its own operating system kernel
- [x] A process with its own view of the system and with limits
- [ ] A packed file that contains a program
---
The packed files are the image. The container is the running process. A thing with its own kernel is a virtual machine.
:::
