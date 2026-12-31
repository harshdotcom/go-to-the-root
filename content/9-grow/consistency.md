---
title: "Consistency: what may a reader see?"
key: Consistency
lead: With several copies, "what is the value?" is not a simple question any more. A system makes a promise about it. When the line between the copies is cut, it must choose between a right answer and any answer.
hook: "Two bank clerks share one account and one telephone. When the line is dead, each can say no, or can risk being wrong."
roots: truth, distance, failure
links: "isolation: what one transaction sees of the others, on one machine; mutex: inside one program a lock gives the same strong promise; replication: where the copies come from; timeouts: from inside, a cut line and a slow line look the same"
terms: "linearizable = the copies behave like one single place: after a write is done, every later read sees it; eventual consistency = when the writes stop, all copies become equal after some time; partition = machines that are running but cannot reach each other; quorum = enough copies that two groups always share one"
docs: "Please stop calling databases CP or AP, Martin Kleppmann | https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html; Dynamo, Amazon's key-value store | https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf"
---
```scene alt="Two bank clerks, Tara and Kabir, each at a desk with the note balance 100. The telephone line between them is cut."
ground(204); person(46,202,{who:'tara',look:'r',mood:'worried',hr:[88,120]}); person(274,202,{who:'kabir',look:'l',mood:'worried',hr:[232,120]}); table(70,202,50,{h:46}); table(200,202,50,{h:46}); paper(76,126,38,28,'100',{size:11.5}); paper(206,126,38,28,'100',{size:11.5}); path('M92 118Q120 60 146 76',{sw:2.4}); path('M174 76Q200 60 228 118',{sw:2.4}); spark(160,76,13); text(160,50,'cut',{size:15}); text(160,24,'Can I pay out 100?',{size:15})
```

::: why
Two machines can only agree by talking, and a message between them needs [time](@latency) and may get lost. While they talk, somebody asks one of them. It can answer at once with what it knows, or wait until it is sure. The first may be old, and the second may take long, or for ever if the line is cut. No clever program removes this choice, because the information is not there yet. So a system has to promise one thing or the other, and you have to know which.
:::

## Promises about reading | strong or eventual | sees every finished write, or sees it later

There are many such promises. Two of them mark the ends:

- **Linearizable**: the copies behave like one single place. When a write has been confirmed, every read that starts afterwards sees it, whoever asks and wherever.
- **Eventual**: if nobody writes any more, all copies become equal after some time. Until then you may see an old value, and even a new one first and an old one after it.

```go run
newest, copies := 2, []int{2, 1} // version 2 has reached one copy
strong := func() int { return newest }
r := rand.New(rand.NewPCG(1, 2))
eventual := func() int { return copies[r.IntN(len(copies))] }

fmt.Print("strong:   ")
for range 8 {
	fmt.Print(strong(), " ")
}
fmt.Print("\neventual: ")
for range 8 {
	fmt.Print(eventual(), " ")
}
fmt.Println()
```

The second reader travels back in time. For a number of likes nobody cares. For "is this seat free?" it means two people on one chair.

## When the line is cut | CAP | in a partition: right, or reachable

Now the machines run, but cannot reach each other. This is a **partition**. A customer stands at each of them. The CAP theorem says what is possible in that moment:

```scene w=640 h=210 alt="Two halves with a cut line between them. Left choice: the machine says I cannot answer. Right choice: the machine answers with a value that may be old." cap="Only while the line is cut do you have to choose."
box(30,40,250,130,'',{fill:'w'}); box(360,40,250,130,'',{fill:'w'}); text(155,28,'stay right',{size:16}); text(485,28,'stay reachable',{size:16}); const a=person(74,164,{who:'mo',k:.85,look:'r',pose:'stop',mood:'worried'}); const b=person(404,164,{who:'mo',k:.85,look:'r',pose:'give',mood:'happy'}); text(190,96,'"I cannot say',{size:14.5}); text(190,115,'this now."',{size:14.5}); text(522,96,'"It is 100, as far',{size:14.5}); text(522,115,'as I know."',{size:14.5}); text(155,196,'some people get no answer',{size:14,c:'soft'}); text(485,196,'some answers are old',{size:14,c:'soft'})
```

- Either the system stays **linearizable**, and then a machine that cannot reach enough of the others must refuse,
- or every machine that is up still **answers**, and then some answers can be old, or two writes can disagree.

Take care with the words. C means linearizable here, which is not the C of ACID. A means that **every** working machine answers. And you do not "choose two of three": the cut happens to you whether you like it or not. While the line works, you can have both. You pay with waiting, because the copies must talk first.

## Groups that overlap | quorum | R + W > N: one copy you ask has the write

You need not wait for all copies. Say that there are N = 3. A write counts when W of them have it. A read asks R of them and takes the newest version. If R + W is more than N, the two groups cannot miss each other:

```go run type hl=27
package main

import (
	"fmt"
	"math/bits"
)

// groups returns all ways to choose k machines out of n.
// Each one is a number: bit 0 stands for machine 0, and so on.
func groups(n, k int) (all []uint) {
	for m := range uint(1) << n {
		if bits.OnesCount(m) == k {
			all = append(all, m)
		}
	}
	return all
}

func main() {
	const n = 3
	for _, c := range [][2]int{{1, 1}, {1, 2}, {2, 2}, {1, 3}} {
		r, w := c[0], c[1]
		missed, total := 0, 0
		for _, read := range groups(n, r) {
			for _, write := range groups(n, w) {
				total++
				// & keeps the machines that are in both groups
				if read&write == 0 {
					missed++
				}
			}
		}
		fmt.Printf("R=%d W=%d: %d of %d pairs of groups miss each other\n",
			r, w, missed, total)
	}
}
```

With R=2 and W=2 one machine may be down, and both reading and writing go on. The Dynamo paper from Amazon names N=3, R=2, W=2 as a common setting. A quorum is a strong tool, but not yet the whole promise: with two writers at the same time, or a write that reached only one machine and then failed, more rules are needed. Leave those to a database.

## Choose for each question | per use | ask what one wrong answer costs

It is not one choice for the whole system. Ask what a wrong or old answer costs, and what no answer costs.

| question | choose |
|---|---|
| pay out money, sell the last seat, take a user name | right, even if some people must wait |
| show a product page, count likes, a list of news | an answer, even if it is a little old |
| the basket of a shop | answer now, repair later: put both versions together |

If you have one PostgreSQL leader and do all the important reads there, you have the strong promise already, as long as this leader lives, and it is not expensive. Most systems can stay there for a long time.

::: trap "The other machine is down"
A machine gets no answer from its partner and concludes that the partner is dead. It cannot know this. A dead machine, a slow machine and a cut line all look like silence. Both sides may think that they are the one who is left. So a group decides by **majority**: only a side that can count more than half of all machines goes on. Two sides cannot both have more than half.
:::

::: predict Five machines, cut into three and two
A system of five needs a majority for every write and every strong read. The network splits: three machines here, two there. What can people do on each side?
---
The side with three goes on as before, because three of five is a majority. The side with two refuses writes and strong reads, although both machines are healthy. When the line is back, those two catch up. This is the "stay right" choice.
:::

::: exercise How many may fail?
Write `majority(n int) int` and `mayFail(n int) int`: how many machines are a majority of n, and how many may be down so that a majority is left. Print it for 1 to 7. What is strange about 4?
---
```go run
func majority(n int) int { return n/2 + 1 }
func mayFail(n int) int { return n - majority(n) }

for n := 1; n <= 7; n++ {
	fmt.Printf("%d machines: majority %d, %d may fail\n",
		n, majority(n), mayFail(n))
}
```

Four machines survive no more failures than three, and there is one more that can break. This is why such groups usually have 3, 5 or 7 members.
:::

::: quiz What does the CAP theorem say?
- [ ] A database can have only two of three good properties at any time
- [ ] Systems with several copies are never linearizable
- [x] While machines cannot reach each other, a system is linearizable or fully available, not both
---
It speaks only about the time of a partition, and only about these two exact meanings. The rest of the time, the question is how long you want to wait for agreement.
:::
