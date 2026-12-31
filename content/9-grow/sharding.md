---
title: "Sharding: split the data by a key"
key: Shard
lead: When one machine cannot hold the data or take the writes, each machine gets a part. A key decides which part. The hard question is what happens on the day you add one more machine.
hook: "Three post counters, sorted by the first letter of the name: you know your counter without asking, until a fourth one opens."
roots: many, distance
links: "replication: copies of the same data, while shards hold different data; maps: a map puts keys into groups with a hash too; indexes: often the cheaper answer to a slow table; tables-keys: the key that decides where a row lives"
terms: "shard = one part of the data on a machine of its own; shard key = the column that decides which part a row belongs to; hash = a number computed from a key that looks random but is always the same; consistent hashing = a way to share keys so that a new machine moves few of them; hot key = one key that gets a large part of the traffic"
docs: "Dynamo, section 4.2 | https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf; Table Partitioning, PostgreSQL 16 | https://www.postgresql.org/docs/16/ddl-partitioning.html"
---
```scene alt="Three counters with the signs A to H, I to P and Q to Z. Zoya with a parcel for Z goes straight to the third one."
ground(204); [['A to H','w'],['I to P','w'],['Q to Z','y']].forEach(([t,f],i)=>{const x=14+i*102; box(x,34,88,26,t,{fill:f,size:14}); box(x,112,88,14,'',{fill:'s',r:2}); line(x+8,60,x+8,112); line(x+80,60,x+80,112); person(x+44,122,{who:['dev','meera','kabir'][i],k:.42,mood:'happy'})}); const z=person(166,202,{who:'zoya',k:.6,look:'r',mood:'happy',pose:'give',walk:true}); held(z,'Zoya',{size:12,dx:14}); arrow([228,166],[258,134],{sw:3}); text(66,170,'no need to ask',{size:14,c:'soft'})
```

::: why
[Replicas](@replication) help with reading. They do not help with writing, because each of them has to do every write, and each needs room for everything. If the writes or the bytes are too many for one machine, the only way left is to give each machine **different** rows. Then everybody who looks for a row must know where it lives, without asking all the machines. The answer must come from the row itself, from something that never changes: its key.
:::

## Each row has one home | the shard key | the key alone tells the machine

Choose one column, for example the customer. Turn it into a number with a **hash**, and let the number choose the machine.

```go run type
func hash(key string) uint64 {
	sum := sha256.Sum256([]byte(key))
	return binary.BigEndian.Uint64(sum[:8])
}

count := make([]int, 4)
for i := range 100_000 {
	key := fmt.Sprint("customer-", i)
	count[hash(key)%4]++
}
fmt.Println(count)
```

The hash looks random, so each of the four machines gets about a quarter. It is also always the same, so every server finds customer 17 without asking anyone.

What you win depends on the question:

- "All orders of customer 17" has the key in it. One machine answers.
- "All orders of yesterday" has no customer in it. You must ask **all** machines and put the answers together.
- A transaction over two customers now goes over two machines. It is slow and difficult, so choose the key such that things that change together live together.

## Add one, and all move | hash mod n | from 4 to 5 machines: 80% moves

The rule `hash % 4` is short, and it has a trap in it. You buy a fifth machine and change the 4 to a 5.

```go run
func hash(key string) uint64 {
	sum := sha256.Sum256([]byte(key))
	return binary.BigEndian.Uint64(sum[:8])
}

moved := 0
for i := range 100_000 {
	h := hash(fmt.Sprint("customer-", i))
	if h%4 != h%5 {
		moved++
	}
}
fmt.Printf("%.1f%% of the customers have a new home\n",
	float64(moved)/1000)
```

A fifth of the keys has to move, because the new machine needs its share. But here four fifths move, most of them between old machines, for nothing. During this time the system is slow, and nobody is sure where a row is.

## A ring | consistent hashing | the new one takes from its neighbours only

Think of all hash values as points on a circle. Place the machines on it too. A key belongs to the first machine you meet when you walk clockwise from the key. A new machine lands somewhere on the circle and takes only the keys that lie right before it. Nobody else changes.

One point for each machine gives very uneven parts. So each machine gets many points, called **virtual nodes**.

```go run hl=16,17,18,26,28
func hash(key string) uint64 {
	sum := sha256.Sum256([]byte(key))
	return binary.BigEndian.Uint64(sum[:8])
}

type Ring struct {
	points []uint64          // sorted
	owner  map[uint64]string // point -> machine
}

func NewRing(machines, each int) *Ring {
	r := &Ring{owner: map[uint64]string{}}
	for m := range machines {
		name := fmt.Sprint("machine-", m)
		for v := range each {
			p := hash(fmt.Sprint(name, "#", v))
			r.points = append(r.points, p)
			r.owner[p] = name
		}
	}
	slices.Sort(r.points)
	return r
}

func (r *Ring) Find(key string) string {
	i, _ := slices.BinarySearch(r.points, hash(key))
	// after the last point comes the first one again
	return r.owner[r.points[i%len(r.points)]]
}

for _, each := range []int{1, 10, 200} {
	four, five := NewRing(4, each), NewRing(5, each)
	moved, count := 0, map[string]int{}
	for i := range 100_000 {
		key := fmt.Sprint("customer-", i)
		a, b := four.Find(key), five.Find(key)
		count[a]++
		if a != b {
			moved++
		}
	}
	sizes := slices.Sorted(maps.Values(count))
	fmt.Printf("%3d points each: %2d%% moves, smallest %d, largest %d\n",
		each, moved/1000, sizes[0], sizes[len(sizes)-1])
}
```

With 200 points for each machine, about a fifth moves, which is what must move, and the parts are nearly equal. This is **consistent hashing**.

::: sim ring Add a machine
Add and remove machines. Compare how many keys change their home on the ring and with the simple remainder.
:::

## One key can be too hot | hot keys | one key lives on one machine

A hash spreads **keys**, not traffic. If one customer is a famous shop with half of all orders, its machine gets half of all orders. More machines do not help, because one key has one home.

What helps depends on the case:

- Many **reads** of one key: a [cache](@caching) in front, or replicas of that shard.
- Many **writes** to one key: split the key by hand. Count the likes under `post-7#0` to `post-7#9`, choose one at random when writing, and add all ten when reading.
- A key like the **date** is the worst choice: everything written today goes to one machine, and the others sleep.

::: trap Sharding too early
Sharding takes away things that you use every day: joins over all rows, transactions over all rows, a unique email over the whole table. Each of them becomes work in your own code. Before you do it, try what is cheaper: [an index](@indexes), fewer queries, a cache, read replicas, a larger machine, moving old rows away. PostgreSQL can also cut one table into **partitions** on the same machine. That helps with old data and keeps one database.
:::

::: predict Find the user by email
The table `users` is split by `id`. A person logs in with an email address. Which machine do you ask?
---
You cannot know it, so you ask all of them, for every login. The usual answer is a second small table, split by email, that holds only the id. Now a login asks two machines and not all of them, but you must keep two tables in agreement.
:::

::: exercise Fixed slots
There is another way without a circle. Make 1000 slots, `slot = hash % 1000`, and never change this number. A table says which machine owns which slot. Move from 4 machines to 5: give 200 slots to the new machine, taken evenly from the others. How many customers move?
---
```go run
func slot(key string) int {
	sum := sha256.Sum256([]byte(key))
	return int(binary.BigEndian.Uint64(sum[:8]) % 1000)
}

owner := make([]int, 1000)
for s := range owner {
	owner[s] = s % 4
}
before := slices.Clone(owner)
for s := range 200 { // slots 0 to 199: 50 from each old machine
	owner[s] = 4
}
moved := 0
for i := range 100_000 {
	s := slot(fmt.Sprint("customer-", i))
	if before[s] != owner[s] {
		moved++
	}
}
fmt.Printf("%.1f%% moved\n", float64(moved)/1000)
```

You pay with a table that everybody must know. In return you decide yourself which slot goes where, and can move a hot slot to a machine of its own.
:::

::: quiz Why does `hash % n` cause trouble when n changes?
- [x] The remainder changes for most keys, so most of them must move
- [ ] The hash of each key changes
- [ ] The new machine gets no keys at all
---
The hash stays the same. But 17 % 4 and 17 % 5 have little to do with each other, so most keys land on another machine, even those that could have stayed.
:::
