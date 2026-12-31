---
title: "Capstone: a service you could run"
key: Capstone
lead: One small service with the parts that a real one needs first. It takes orders for a tea stall, never takes the same order twice, says when it is ready, and leaves politely. It is short enough to read in one sitting.
hook: "A finished chair is small, but it has all four legs."
roots: failure, truth, trust
links: "project-orders-api: the same promise, without a disk; project-bookings: how to test it with a crowd; graceful-shutdown: the last page of main; idempotency: the key that makes a retry safe; project-layout: how to cut this file when it grows"
terms: "walking skeleton = the smallest version of a system that already goes through every layer"
docs: "Package database/sql | https://pkg.go.dev/database/sql; Package net/http | https://pkg.go.dev/net/http; INSERT, ON CONFLICT | https://www.postgresql.org/docs/16/sql-insert.html"
---
```scene alt="Asha stands proudly beside a finished chair with four legs. The legs carry the words check, save, limit and stop."
ground(204); path('M108 128H196V140H108Z',{fill:'y'}); path('M186 128V58H196V128Z',{fill:'y'}); for (const x of [112,136,164,188]) line(x,140,x,204,{sw:4}); text(92,176,'check',{size:13.5,anchor:'end'}); arrow([94,172],[108,168]); text(92,150,'save',{size:13.5,anchor:'end'}); text(152,44,'four legs',{size:14}); person(262,202,{who:'asha',look:'l',pose:'cheer',mood:'happy'}); text(60,100,'limit',{size:13.5}); text(60,122,'stop',{size:13.5})
```

::: why
Parts that work alone can still fail together: the pool is closed before the last request has finished, or the handler waits longer than the server allows. The way to find that out early is to build the thinnest version that already goes through **every** layer, and to run it. After that, each new feature grows on something that stands.
:::

## The promise | promise first | three addresses, one table

| Request | Answer |
| --- | --- |
| `POST /orders` with an `Idempotency-Key` | 201 and the order; the same key again gives the same order |
| `GET /orders/{id}` | 200, or 404 |
| `GET /ready` | 200 when the database answers, else 503 |

```sql run file=schema.sql
create table orders (
  id     bigint generated always as identity primary key,
  key    text not null unique,
  tea    text not null check (length(tea) between 1 and 40),
  cups   int  not null check (cups between 1 and 50),
  at     timestamptz not null default now()
);
```

The table refuses what must never be true, even if the program has a mistake one day.

## The store | the store | one statement, safe to repeat

```go test file=store.go quiet type
package main

import (
	"context"
	"database/sql"
	"errors"
)

type Order struct {
	ID   int64  `json:"id"`
	Tea  string `json:"tea"`
	Cups int    `json:"cups"`
}

var ErrNotFound = errors.New("no such order")
var ErrKeyReused = errors.New("this key belongs to another order")

type Store struct{ DB *sql.DB }

// Create saves an order. The same key again returns the order that is there.
func (s Store) Create(ctx context.Context, key string, o Order) (Order, error) {
	err := s.DB.QueryRowContext(ctx, `
		insert into orders (key, tea, cups) values ($1, $2, $3)
		on conflict (key) do nothing returning id`,
		key, o.Tea, o.Cups).Scan(&o.ID)
	if !errors.Is(err, sql.ErrNoRows) {
		return o, err // saved, or a real error
	}
	var old Order
	err = s.DB.QueryRowContext(ctx,
		`select id, tea, cups from orders where key = $1`,
		key).Scan(&old.ID, &old.Tea, &old.Cups)
	if err != nil {
		return Order{}, err
	}
	if old.Tea != o.Tea || old.Cups != o.Cups {
		return Order{}, ErrKeyReused
	}
	return old, nil
}

func (s Store) Get(ctx context.Context, id int64) (Order, error) {
	o := Order{ID: id}
	err := s.DB.QueryRowContext(ctx,
		`select tea, cups from orders where id = $1`,
		id).Scan(&o.Tea, &o.Cups)
	if errors.Is(err, sql.ErrNoRows) {
		return Order{}, ErrNotFound
	}
	return o, err
}
```

There is no "look first, then insert". The database decides who came first, as in [the seat project](@project-bookings).

## The web | the web | limit, parse, call, translate the error

```go test file=web.go with=store.go quiet
package main

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func answer(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func problem(w http.ResponseWriter, r *http.Request, err error) {
	code := http.StatusInternalServerError
	switch {
	case errors.Is(err, ErrNotFound):
		code = http.StatusNotFound
	case errors.Is(err, ErrKeyReused):
		code = http.StatusUnprocessableEntity
	default: // the details stay here, not in the answer
		slog.ErrorContext(r.Context(), "request failed", "path", r.URL.Path, "err", err)
	}
	answer(w, code, map[string]string{"error": http.StatusText(code)})
}

func routes(s Store) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /orders", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Tea  string `json:"tea"`
			Cups int    `json:"cups"`
		}
		key := r.Header.Get("Idempotency-Key")
		err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in)
		in.Tea = strings.TrimSpace(in.Tea)
		if err != nil || key == "" || len(key) > 100 ||
			in.Tea == "" || len(in.Tea) > 40 ||
			in.Cups < 1 || in.Cups > 50 {
			answer(w, http.StatusBadRequest, map[string]string{
				"error": "need a short key, a tea and 1 to 50 cups"})
			return
		}
		o, err := s.Create(r.Context(), key, Order{Tea: in.Tea, Cups: in.Cups})
		if err != nil {
			problem(w, r, err)
			return
		}
		answer(w, http.StatusCreated, o)
	})
	mux.HandleFunc("GET /orders/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil {
			problem(w, r, ErrNotFound)
			return
		}
		o, err := s.Get(r.Context(), id)
		if err != nil {
			problem(w, r, err)
			return
		}
		answer(w, http.StatusOK, o)
	})
	mux.HandleFunc("GET /ready", func(w http.ResponseWriter, r *http.Request) {
		if err := s.DB.PingContext(r.Context()); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Write([]byte("ready\n"))
	})
	// no request may wait for the database longer than two seconds
	return http.TimeoutHandler(mux, 2*time.Second, "too slow\n")
}
```

One thing is left out here on purpose: the service does not ask **who** is calling, so anyone can read order 1, 2, 3. Before strangers use it, add a [login](@sessions-tokens) and [permissions](@permissions), and make the key unique for each customer.

## Start, serve, stop | main connects | settings, pool, limits, a clean end

```go test file=main.go with=store.go,web.go quiet
package main

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func main() {
	if err := run(); err != nil {
		slog.Error("stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(),
		os.Interrupt, syscall.SIGTERM)
	defer stop()

	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer db.Close() // last: the requests need it until the end
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(10)

	srv := &http.Server{
		Addr: ":8080", Handler: routes(Store{db}),
		ReadHeaderTimeout: 2 * time.Second, ReadTimeout: 5 * time.Second,
		WriteTimeout: 5 * time.Second, IdleTimeout: time.Minute,
	}
	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	slog.Info("listening", "addr", srv.Addr)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	slog.Info("finishing open requests")
	end, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(end); err != nil {
		return err
	}
	if err := <-failed; !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	slog.Info("bye")
	return nil
}
```

Now run it, order twice with the same key, ask for something wrong, and stop it:

```sh run with=schema.sql,store.go,web.go,main.go vary setup="go build -o stall ."
$ ./stall &
$ curl -s localhost:8080/ready
$ curl -s -w '%{http_code}\n' -H 'Idempotency-Key: k1' -d '{"tea":"ginger","cups":2}' localhost:8080/orders
$ curl -s -w '%{http_code}\n' -H 'Idempotency-Key: k1' -d '{"tea":"ginger","cups":2}' localhost:8080/orders
$ curl -s -w '%{http_code}\n' -H 'Idempotency-Key: k1' -d '{"tea":"mint","cups":9}' localhost:8080/orders
$ curl -s -w '%{http_code}\n' localhost:8080/orders/1
$ curl -s -w '%{http_code}\n' localhost:8080/orders/99
$ kill -TERM %1; wait %1; echo "exit code $?"
```

::: trap Closing the pool too early
If `db.Close()` stands before `srv.Shutdown`, the last requests lose their database in the middle of their work. Things are closed in the opposite order in which they were opened. `defer` does that for you, as long as you open the pool first.
:::

::: predict The database goes away
The service runs, and somebody stops PostgreSQL. What do `/ready`, `GET /orders/1` and the process itself do?
---
`/ready` answers 503, so a [balancer](@load-balancing) sends nobody here. `GET /orders/1` answers 500, and the log holds the reason. The process **keeps running**, because the fault is not its own. When the database comes back, the pool opens new connections and all is well, without a restart.
:::

::: exercise Make it yours
Add these one at a time, and run the service after each: a request number in every log line ([middleware](@middleware)), a list `GET /orders` with a cursor ([pagination](@pagination)), a [rate limit](@rate-limits) for each caller, three numbers at `/metrics` ([metrics](@metrics-traces)), a test with fifty goroutines and one key ([the crowd](@project-bookings)), and a small [image](@containers).
---
There is no single solution, but there is a check. After each step you should be able to say which of the [seven facts](@seven-roots) it answers to. The test with one key and fifty goroutines must leave exactly one row in the table.
:::

::: quiz Why does the service not stop when the database is down?
- [x] It is not broken itself, and it recovers by itself when the database returns
- [ ] Because `defer db.Close()` has not run yet
- [ ] Because `sql.Open` hides all errors
---
A restart would not repair the database. It would only add a second problem, and if every copy did it, there would be nobody left to answer.
:::
