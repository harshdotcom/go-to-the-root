---
title: "Where to grow from here"
key: Next steps
lead: You have the map. Now it needs weather. Choose one thing to build, one to read, and one to teach.
hook: "A tree does not grow by being looked at. Plant one thing and water it."
roots: change
links: "capstone: the service you can keep growing; how-to-learn: the rhythm that keeps the map alive; style: how to read the code of other people"
terms: "spaced practice = repeating something with growing gaps between the rounds"
docs: "Effective Go | https://go.dev/doc/effective_go; Go release history | https://go.dev/doc/devel/release; PostgreSQL 16 documentation | https://www.postgresql.org/docs/16/index.html"
---
```scene alt="Om waters a small plant with three leaves. Beside it stands a watering can and a calendar page."
ground(204); path('M206 204C206 184 208 172 206 150',{sw:3}); path('M206 176C190 176 184 164 182 154C198 154 206 162 206 176Z',{fill:'y'}); path('M206 166C222 166 228 154 230 144C214 144 206 152 206 166Z',{fill:'y'}); path('M206 150C198 140 200 128 206 120C212 128 214 140 206 150Z',{fill:'y'}); person(96,202,{who:'om',look:'r',mood:'happy',hr:[128,142]}); box(122,136,30,24,'',{fill:'b'}); line(152,142,170,132); for (const [x,y] of [[176,140],[180,150],[172,152]]) dot(x,y,2,'b'); paper(250,60,56,50,'today',{size:12})
```

::: why
What you do not use fades, and what you only read was never quite yours. Skill comes from three things that no course can do for you: building something that somebody uses, reading code that is better than yours, and explaining an idea until the other person nods. The map helps with all three, because it shows you where the gaps are.
:::

## Build one real thing | build | small, used by a person, running

Choose something small that a real person will use: a club's sign-up list, a price watcher, a bot for your team. Put it on a machine, and look after it for three months. The first night when it stops will teach you more about branch ten than branch ten did.

Let the service from [the capstone](@capstone) be the seed. It already has all its legs.

## Read good code | read | the standard library is open

The standard library is written in the language you know, and it is a pleasure to read. Start with small functions. The tool shows you the source of any of them:

```sh run
$ go doc -src strings.Cut
```

After `strings.Cut` read `bufio.Scanner`, then `net/http.Server.Serve`. In the last one you will meet a loop with `Accept` and a `go` statement: the server of [http-by-hand](@http-by-hand), grown up.

## Go deeper on one branch | one branch | choose the one that pulls you

| If this pulls you | Look at |
| --- | --- |
| How data is stored | The chapters on indexes and MVCC in the PostgreSQL manual |
| Many machines, one truth | How consensus works: read the Raft paper |
| Speed | The runtime's own guide to the garbage collector, and `pprof` on your own program |
| Being trusted | The OWASP cheat sheets, one for each lesson of "Trust nobody" |
| Machines that act in the world | Robots are backends with wheels: sensors are streams, motors are writes that you cannot roll back |

One branch deep and nine branches known is a good shape for an engineer.

## Keep the map alive | keep it | review often, redraw once a month

Do the [review](review.html) in the first minutes of your day. Once a month take an empty sheet and draw the ten branches with their limbs. Where the pencil stops, there is your next lesson. A new Go comes out every six months, so read its release notes, and ask of each change which fact it answers to.

::: trap One more course
Starting another course feels like progress, because the beginning is always light. If you have finished this one and built nothing, the next step is not a course.
:::

::: predict What will be out of date first?
Which part of this map will be wrong first: the names of tools, the numbers, or the seven facts?
---
The numbers, within a few years, because hardware changes. Then the tools. The facts stay: a signal will still need time, and machines will still fail.
:::

::: exercise Teach one lesson
Choose one lesson. Explain it to somebody in five minutes, with a pencil and without a screen. Start with why it exists, not with what it is.
---
Notice where you slowed down, or used a word that you could not explain. That is the twig to read again. If the other person asks "but why?", you did it right.
:::

::: quiz You have one free hour. What helps your memory most?
- [ ] Reading two lessons again with a marker
- [x] Drawing a branch from memory, then checking it
- [ ] Looking at the whole map for a long time
---
Both others feel smooth, and that is the trouble. Pulling something out of your memory is the act that makes it stronger.
:::
