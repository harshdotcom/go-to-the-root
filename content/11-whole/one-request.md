---
title: "One request, the whole tree"
key: One request
lead: Zoya presses "Order". Before the answer is on her screen, almost every branch of the map has had its turn. Walk the way once slowly, and the map becomes one story.
hook: "One drop of water goes up through every root and out through every leaf."
roots: distance, failure
links: "what-is-a-backend: the loop where this story began; middleware: the skins that the request passes; transactions: the moment when the order becomes true; metrics-traces: how you see this way in real life; timeouts: every step on the way has an end"
terms: "request path = all the steps between a question and its answer; critical path = the steps whose times add up, because each waits for the one before"
docs: "RFC 9110: HTTP Semantics | https://www.rfc-editor.org/rfc/rfc9110.html; Package net/http | https://pkg.go.dev/net/http"
---
```scene alt="Zoya holds a phone. A line runs from it through a cloud, a door and a server to a cabinet, and back again."
ground(204); const z=person(42,202,{who:'zoya',look:'r',pose:'hold',mood:'happy'}); box(66,120,20,32,'',{fill:'y'}); cloud(104,52,74,48,'net'); door(178,202,{w:34,h:74,label:'TLS'}); machine(222,92,76,40,'API',{size:15,fill:'y'}); cabinet(226,158,['orders'],{w:70,rh:30}); path('M88 126C100 96 104 84 116 80',{c:'b'}); path('M172 84C184 92 186 108 206 112',{c:'b'}); arrow([246,132],[246,156],{c:'b'}); arrow([276,156],[276,134],{c:'g'}); 
```

::: why
You learned the parts one at a time, because nobody can learn ten things at once. But a real failure does not say which chapter it belongs to. It says "the page is slow". To find the place, you need the whole way in your head, in the right order, with a rough time for each step. That is one story, and a story is something that people remember well.
:::

## The way there | the way there | name, connection, lock, request

Her phone starts with a name and ends with bytes on a wire. Nothing of your program has run yet.

| Step | What happens | Lesson |
| --- | --- | --- |
| 1 | `shop.example` becomes an address, often from a cache | [dns](@dns) |
| 2 | Three packets open a connection: one round trip | [tcp](@tcp) |
| 3 | Keys are agreed and the certificate is checked: one more | [tls](@tls) |
| 4 | `POST /orders` goes out, with a key that names the wish | [http-by-hand](@http-by-hand), [idempotency](@idempotency) |
| 5 | A balancer passes it to a server that is ready | [load-balancing](@load-balancing) |

Steps 2 and 3 cost round trips, so distance decides here. That is why the phone keeps the connection open for the next request.

## Inside the server | inside | skins, parse, rules, one commit

```scene w=640 h=200 alt="A request passes four boxes from left to right: middleware, handler, rules, store. An arrow leads down to the database and the answer goes back." cap="The request goes in through the layers, and the answer comes back through the same ones."
const n=[['middleware','id, log, limit'],['handler','parse, answer'],['rules','may she? is it right?'],['store','one transaction']]; n.forEach(([a,b],i)=>{box(20+i*156,56,132,58,a,{fill:i==3?'y':'w',size:16}); text(86+i*156,134,b,{size:13.5,c:'soft'}); if(i<3){arrow([152+i*156,76],[174+i*156,76],{c:'b'}); arrow([174+i*156,96],[152+i*156,96],{c:'g'})}}); text(16,34,'POST /orders',{anchor:'start',mono:true,size:14}); text(624,34,'COMMIT',{anchor:'end',mono:true,size:14}); text(320,176,'one goroutine carries the request all the way',{size:15})
```

`net/http` gives each request a [goroutine](@goroutines). It carries a [context](@context) that ends when Zoya gives up. [Middleware](@middleware) adds a number for the log and checks the [rate limit](@rate-limits). The handler turns bytes into a checked type. The rules ask whether she [may](@permissions) do this. The store saves the order and the key in one [transaction](@transactions).

The commit is the moment that counts. Before it, nothing has happened. After it, the order is true, even if the lights go out.

## The way back, and after | the way back | 201 now, the slow work later

`201 Created` travels back over the open connection. The e-mail is not sent yet: a line in the [outbox](@at-least-once) says that it must be, and a worker does it a moment later. The [metrics](@metrics-traces) count one more request and how long it took.

If the answer is lost, her phone asks again with the same key and gets the same order. Nothing in this story needs luck.

## Where does the time go? | the times | add what waits, skip what runs beside

Give each step a rough time and add up. The numbers here are assumptions for one example, not measurements:

```go run type
type Step struct {
	Name string
	Took time.Duration
	Warm bool // also needed when the connection is open already
}

steps := []Step{
	{"dns", 20 * time.Millisecond, false},
	{"tcp", 40 * time.Millisecond, false},
	{"tls", 40 * time.Millisecond, false},
	{"request and answer on the way", 40 * time.Millisecond, true},
	{"program", 2 * time.Millisecond, true},
	{"database", 8 * time.Millisecond, true},
}

var first, next time.Duration
for _, s := range steps {
	first += s.Took
	if s.Warm {
		next += s.Took
	}
}
fmt.Println("first request:", first)
fmt.Println("next request: ", next)
fmt.Printf("program: %.0f%% of the next one\n", 100*float64(2*time.Millisecond)/float64(next))
```

With a phone far away, the network is most of it. Making the Go code twice as fast would save one millisecond. So measure the whole way before you tune a part.

::: trap Fixing the step you know best
A page is slow, and a Go programmer opens the profiler, while a database person looks for an index. Look at the times of all steps first. The [trace](@metrics-traces) of one slow request answers in a minute what a week of tuning does not.
:::

::: predict The answer gets lost
The order was committed. Then the connection breaks before `201` arrives, and the phone tries again with the same key. How many orders are there, and what does Zoya see?
---
One order. The server finds the key, does not create anything, and sends the saved answer. Zoya sees success. Without the key there would be two orders and one unhappy customer.
:::

::: exercise Draw the whole way
Take a large sheet. Draw Zoya on the left and the disk on the right. Without looking, write every step between them, there and back. Then mark for each step which of the [seven facts](@seven-roots) it answers to, and what happens if it fails.
---
Yours is right if it holds at least these: name, connection, keys, balancer, middleware, handler, rules, transaction, commit, answer, outbox. Common gaps are the balancer, the limit on the body, and what happens after the answer.
:::

::: quiz At which moment is the order true?
- [ ] When the handler has checked the input
- [x] When the database has committed the transaction
- [ ] When Zoya sees 201 on her screen
---
Before the commit a crash leaves nothing. After it, the order exists even if the answer never arrives. What the screen says is only news about it.
:::
