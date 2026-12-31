---
title: Go on one page
lead: The forms you use every day, in small programs that run. Each heading leads back to its lessons.
docs: "The Go Programming Language Specification | https://go.dev/ref/spec; Standard library | https://pkg.go.dev/std"
---
## Names and values

[variables](@variables), [constants](@constants), [numbers](@numbers), [strings](@strings)

```go run
const limit = 100        // never changes
name := "Asha"           // make and set; the type is string
var count int            // zero value: 0
count, name = 3, "Meera" // set two at once
half := float64(count) / 2
fmt.Printf("%s %d %.1f %v %q %T\n", name, count, half, limit, name, half)
for i, r := range "né" {
	fmt.Print(i, ":", string(r), " ")
}
fmt.Println(len("né"), "bytes")
```

## Decide and repeat

[if and switch](@if-switch), [loops](@for-loops)

```go run
for i := range 3 { // 0, 1, 2
	if i == 1 {
		continue
	}
	fmt.Print(i, " ")
}
n := 8
for n > 1 {
	n /= 2
}
switch {
case n == 1:
	fmt.Println("down to one")
default:
	fmt.Println("something else")
}
```

## Functions

[functions](@functions), [closures](@closures), [defer](@defer), [errors](@errors)

```go run
func divide(a, b int) (int, error) {
	if b == 0 {
		return 0, errors.New("division by zero")
	}
	return a / b, nil
}

defer fmt.Println("runs last")
if _, err := divide(6, 0); err != nil {
	fmt.Println("error:", err)
}
add := func(x int) func(int) int { return func(y int) int { return x + y } }
fmt.Println(add(2)(3))
```

## Slices and maps

[slices](@slices), [append](@append), [slice traps](@slice-traps), [maps](@maps)

```go run
s := []int{30, 10, 20}
s = append(s, 40)
slices.Sort(s)
fmt.Println(s[1:3], len(s), slices.Contains(s, 20), slices.Max(s))
own := slices.Clone(s[:2]) // no shared array

ages := map[string]int{"Om": 9}
ages["Zoya"] = 24
age, ok := ages["Ravi"]
delete(ages, "Om")
fmt.Println(own, age, ok, slices.Sorted(maps.Keys(ages)))
```

## Types, methods, interfaces

[structs](@structs), [methods](@methods), [interfaces](@interfaces), [embedding](@embedding), [generics](@generics)

```go run
type Shape interface{ Area() float64 }

type Square struct{ Side float64 }

func (s Square) Area() float64 { return s.Side * s.Side }
func (s *Square) Grow(by float64) { s.Side += by }

func Map[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

q := Square{Side: 2}
q.Grow(1)
var s Shape = q
if sq, ok := s.(Square); ok {
	fmt.Printf("%+v %.0f\n", sq, s.Area())
}
fmt.Println(Map([]int{1, 2}, func(n int) string { return fmt.Sprint(n * n) }))
```

## Errors that tell

[wrapping](@wrapping-errors), [panic](@panic)

```go run
type NotFound struct{ Name string }

func (e NotFound) Error() string { return e.Name + " not found" }

err := fmt.Errorf("load profile: %w", NotFound{"Om"})
if nf, ok := errors.AsType[NotFound](err); ok {
	fmt.Println(nf.Name, "|", err)
}
_, err = os.Open("nothing.txt")
fmt.Println(errors.Is(err, os.ErrNotExist))
```

## Many at once

[waiting](@waiting), [mutex](@mutex), [channels](@channels), [select](@select), [context](@context)

```go run
var wg sync.WaitGroup
var mu sync.Mutex
sum := 0
for i := range 10 {
	wg.Go(func() {
		mu.Lock()
		defer mu.Unlock()
		sum += i
	})
}
wg.Wait()

ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
defer cancel()
answers := make(chan string)
select {
case a := <-answers:
	fmt.Println(a)
case <-ctx.Done():
	fmt.Println(sum, ctx.Err())
}
```

## JSON and the web

[json](@json), [server](@http-server), [routing](@routing), [bodies](@requests-responses), [client](@http-client)

```go run
type Tea struct {
	Name string `json:"name"`
	Cups int    `json:"cups,omitzero"`
}

mux := http.NewServeMux()
mux.HandleFunc("GET /tea/{name}", func(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(Tea{Name: r.PathValue("name")})
})
srv := httptest.NewServer(mux)
defer srv.Close()

client := &http.Client{Timeout: time.Second}
resp, err := client.Get(srv.URL + "/tea/mint")
if err != nil {
	panic(err)
}
defer resp.Body.Close()
body, _ := io.ReadAll(resp.Body)
fmt.Print(resp.StatusCode, " ", string(body))
```

## The tool

[go-tool](@go-tool), [testing](@testing), [benchmarks](@benchmarks), [profiling](@profiling), [modules](@modules)

| Command | What it does |
| --- | --- |
| `go run .` | build and start the program in this folder |
| `go build -o app .` | make one file |
| `go test ./...` | run all tests; `-race` looks for data races |
| `go test -bench=. -benchmem` | measure |
| `go vet ./...` | find likely mistakes |
| `gofmt -w .` | bring all files into the one form |
| `go doc strings.Cut` | read the documentation |
| `go mod init name`, `go mod tidy` | begin a module, bring its list up to date |
| `go get example.com/pkg@latest` | add or raise a dependency |
