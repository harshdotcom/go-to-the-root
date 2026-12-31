---
title: "Maps: calculate where to look"
key: Map
lead: A map finds a value by its key, such as a price by its name, and takes about the same time for ten entries as for ten million. The trick is to calculate the place and not to search for it.
hook: "A map is a wall of pigeonholes: a rule turns the name into the number of a hole, so you look in one place and not in all of them."
roots: bytes, distance
links: "arrays: the row of places underneath; caching: a cache is a map with a plan for forgetting; sharding: the same rule chooses a machine and not a hole; indexes: a database needs order too, so it uses a tree"
terms: "map = a collection that finds a value by its key; key = what you look up; hash function = a rule that turns a key into a number, always the same number for the same key; hash table = an array in which the hash of the key says where to look; collision = two keys that lead to the same place"
docs: "Go maps in action | https://go.dev/blog/maps; Faster Go maps with Swiss Tables | https://go.dev/blog/swisstable"
---
```scene alt="Zoya holds a letter for tea. A rule turns the word tea into the number 2, and an arrow leads to pigeonhole 2 in a wall of eight."
ground(204); const z=person(48,202,{who:'zoya',look:'r',pose:'give',mood:'happy'}); held(z,'tea',{size:14,fill:'w'}); box(116,40,70,38,'hash',{fill:'y',mono:true,size:16}); arrow([88,110],[124,82],{bend:-.2}); for (let i=0;i<8;i++) { const x=204+(i%2)*52, y=26+Math.floor(i/2)*44; box(x,y,52,44,'',{fill:i===2?'y':'w',r:0}); text(x+11,y+16,String(i),{mono:true,size:13,c:'soft'}); } text(236,102,'40',{mono:true,size:16}); arrow([158,82],[200,96],{bend:.15}); text(168,122,'2',{mono:true,size:20})
```

::: why
You have ten thousand prices, and someone asks for "tea". In a list you would compare name after name, five thousand times on average. But an [array](@arrays) finds place number 2 at once, by calculation. If only the word "tea" were a number! So make it one: take a rule that turns any text into a number, always the same number for the same text. Use the number as the place. Now you calculate where to look, and the size of the collection hardly matters.
:::

## The trick, built by hand | hash the key | key, number, place: no searching

Here is a small one. The rule: add up the bytes of the key, and take the rest after dividing by 8. (`[8][]Entry` is an array of eight lists.)

```go run type
type Entry struct {
	Key   string
	Value int
}

func hash(key string) int {
	sum := 0
	for i := range len(key) {
		sum += int(key[i])
	}
	return sum % 8
}

var holes [8][]Entry
for _, e := range []Entry{{"tea", 40}, {"coffee", 60}, {"eat", 5}} {
	n := hash(e.Key)
	holes[n] = append(holes[n], e)
	fmt.Println(e.Key, "goes to hole", n)
}

for _, e := range holes[hash("tea")] {
	if e.Key == "tea" {
		fmt.Println("tea costs", e.Value)
	}
}
```

To find "tea", the program looked into one hole and compared only what lies there. "tea" and "eat" share a hole, because they have the same letters. This is a **collision**, and it is why the key is stored next to the value. Our rule is a weak one. A good rule spreads the keys evenly, and when the holes fill up, a larger wall is built. This is a **hash table**.

## Go has it built in | map[string]int | set, get, delete, len

```go run type
prices := map[string]int{"tea": 40, "coffee": 60}
prices["juice"] = 80
prices["tea"] = 45
delete(prices, "coffee")
fmt.Println(prices["tea"], len(prices))
fmt.Println(prices)
```

Read the type as "map from string to int". The key can be any type that `==` can compare: numbers, strings, and structs made of them. A slice cannot be a key. `delete` with a key that is not there does nothing.

An empty map is `map[string]int{}` or `make(map[string]int)`. Remember that you cannot write to a [nil map](@zero-values).

## Is it there at all? | comma ok | value, ok := m[key]

For a key that is missing, a map gives the zero value. Is juice free, or do we not sell it? The second result tells you:

```go run type
prices := map[string]int{"tea": 40, "water": 0}

price, ok := prices["water"]
fmt.Println(price, ok)

if price, ok := prices["juice"]; ok {
	fmt.Println("juice costs", price)
} else {
	fmt.Println("we have no juice")
}
```

Sometimes the zero value is exactly right, and then the code becomes very short. Counting words, for example (`strings.Fields` cuts a text into its words):

```go run
count := map[string]int{}
for _, word := range strings.Fields("to be or not to be") {
	count[word]++
}
fmt.Println(count["to"], count["or"], count["go"])
```

## There is no order | no order | sort the keys when order matters

```go run vary
prices := map[string]int{"tea": 40, "coffee": 60, "juice": 80, "water": 0}
for range 3 {
	for name := range prices {
		fmt.Print(name, " ")
	}
	fmt.Println()
}
```

The places come from the hash, not from the alphabet and not from the order in which you added them. Go even begins each walk at a random place, so that nobody starts to rely on an order by accident. If people will read the result, sort the keys first:

```go run
prices := map[string]int{"tea": 40, "coffee": 60, "juice": 80}
for _, name := range slices.Sorted(maps.Keys(prices)) {
	fmt.Println(name, prices[name])
}
```

(`fmt.Println` of a whole map sorts the keys for you. That is a kindness of the package `fmt`, not an order in the map.)

::: note A map is shared, and not protected
A map value is a small thing that points to the table, so handing it to a function shares the entries. And if one part of a program writes to it while another part uses it **at the same time**, the program is broken. How to protect it is a topic of [the fourth branch](@mutex).
:::

::: deep How Go's own map is built
Since Go 1.24 the map follows a design called **Swiss Tables**. The places come in groups of eight, and each group has eight small control bytes. For a used place, the control byte holds 7 bits of the key's hash. A lookup calculates the group, then compares its 7 bits with all eight control bytes at once. Only where they match does it compare the real key. Most wrong places are ruled out without touching them.

When a table gets too full, it grows. One table has at most 1024 places. When such a table is too full, it is split into two, so that no single write has to move a huge map.
:::

::: trap A struct inside a map
```go error="cannot assign to struct field"
type Item struct{ Count int }

stock := map[string]Item{"tea": {Count: 3}}
stock["tea"].Count = 2
fmt.Println(stock)
```

The map may move its entries when it grows, so Go does not let you hold on to one from inside. Take the value out, change it, and put it back:

```go run
type Item struct{ Count int }

stock := map[string]Item{"tea": {Count: 3}}
item := stock["tea"]
item.Count = 2
stock["tea"] = item
fmt.Println(stock)
```
:::

::: predict One map or two?
```go run
a := map[string]int{"tea": 40}
b := a
b["tea"] = 99
fmt.Println(a["tea"], b["tea"])
```
---
Both show 99. `b := a` copied the small value that points to the table, not the table. For a second table, use `maps.Clone(a)`.
:::

::: exercise The first letter that comes twice
Write `firstTwice(text string) (string, bool)`. It returns the first letter that has been seen before, or `false` if there is none.
---
```go run
func firstTwice(text string) (string, bool) {
	seen := map[rune]bool{}
	for _, r := range text {
		if seen[r] {
			return string(r), true
		}
		seen[r] = true
	}
	return "", false
}

fmt.Println(firstTwice("abacus"))
fmt.Println(firstTwice("backend"))
```

A map to `bool` is a **set**: it remembers what you have seen. For a missing key it says `false`, which is the right answer here.
:::

::: quiz Why does a lookup in a map with a million entries take about as long as in one with a thousand?
- [ ] Because Go keeps the keys sorted
- [x] Because the key itself is turned into the place to look
- [ ] Because the most used entries stand first
---
The hash of the key says which small group to look at. The other entries are never touched. (A very large map no longer fits into the processor's cache, so it does get somewhat slower.)
:::
