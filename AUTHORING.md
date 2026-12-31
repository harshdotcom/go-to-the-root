# How a lesson is written

One file per lesson, `content/<branch>/<id>.md`. The map is `tools/course.mjs`: ten branches, three limbs each, four lessons on a limb, and the crown. **A lesson may only use ideas from lessons before it**, and links to others as `[text](@lesson-id)`. Read `content/2-memory/slices.md` and `content/7-contract/idempotency.md` first: they are the measure.

The course is a **mind map**. Each lesson is one node: a picture, one keyword, and 3 or 4 twigs (its sections). A learner sees the twigs at the top as a small map, reads, and at the end draws them again from memory. So the keyword and the short answer of each section must be worth remembering on their own.

## Front matter

- `title`; `key` (the word on the map, at most 16 letters); `lead` (one or two plain sentences).
- `hook`: one sentence that ties the opening picture to the idea. A concrete, everyday comparison that is **true in the way that matters**.
- `roots`: one or two of bytes, change, distance, many, failure, truth, trust (see `roots` in tools/course.mjs): the basic facts this lesson answers to.
- `links`: 2 to 4 cross-connections, `id: why they belong together; id: ...`. At least one across the border between Go (branches 1 to 5) and backend (6 to 10) where a real one exists. No semicolon inside a reason.
- `terms`: `word = short meaning; ...`: the words this lesson introduces. They become the glossary.
- `docs`: `Title | https://...; ...`: one to three official or primary pages (go.dev, pkg.go.dev, RFCs, postgresql.org, the original paper). Open every one with WebFetch and check that it says what you claim.

## Body, in this order

1. ` ```scene alt="..." `: the hook picture. The first thing in the file. It must be understood without words, and be remembered.
2. `::: why` ... `:::` : the **first principle**. Which fact about computers, networks or people makes this necessary? What goes wrong without it? Reason from the ground up in 3 to 6 sentences; do not start with a definition.
3. Three or four sections: `## Heading | keyword | what to say from memory`. Keyword at most 22 letters, the answer at most 58. A little theory, then code. In Go lessons one block has `type` (the reader types it by hand).
4. `::: watch Title` where values change step by step (Go only). The values are taken from the real run.
5. `::: trap Title`: the mistake people really make, with the real message or the real wrong result.
6. `::: predict Question`, code or a situation, `---`, the answer.
7. `::: exercise Title`, task, `---`, a solution that runs.
8. `::: quiz Question`, options `- [ ]` / `- [x]` (exactly one right, not always in the same place), `---`, why.

No recap: the build makes it from the keywords. Also there: `::: idea Title` (one coloured box for the one rule), `::: note Title`, `::: deep Title` (closed, for the curious), `::: sim <name> Title` where your brief names one. One or two more scenes inside a lesson where a picture explains better than words (what is where in memory, who talks to whom, what waits for what); wide ones (`w=640`) are good for flows between machines.

About 5 to 7 KB. Short plain sentences, words that a learner of English knows, British spelling, "you". No long dashes. Not "simply", "just", "obviously", "easy". Explain a term in the sentence where it first appears. Say what is true: if something holds only for one version, one database or 64-bit machines, say so. No invented numbers. If you give a number that you did not measure in an example, it comes from a page in `docs`. Do not claim that everybody does something.

## Code blocks

Real tabs, gofmt form (checked). Lines under 78 characters, tab counted as 4. Go 1.27: use today's Go (`for i := range 3`, `wg.Go`, `slices`, `maps`, `min`, `errors.AsType`, `new(expr)`, `b.Loop()`, `t.Context()`, `ServeMux` patterns with methods, `log/slog`, `math/rand/v2`, `any`, `omitzero`). Standard library only: other modules cannot be downloaded here, except `golang.org/x/sync/errgroup` and, for database lessons, `database/sql` with `_ "github.com/jackc/pgx/v5/stdlib"` (driver name `pgx`, error type `*pgconn.PgError`; it runs against a real PostgreSQL 16 through a small stand-in driver of ours).

A Go block without a `package` line is a **snippet**: top-level `func` and `type` stay outside, all other lines go into `main`, and the standard imports are added. The page shows the snippet, and the Copy button gives the whole program. Use snippets from the third lesson on; show whole programs where the frame matters (files, packages, servers, imports that are the point).

- ` ```go run ` runs and shows its output. Add `type`, `hl=2,4-5` (marked lines), `file=shop.go`, `with=shop.go,go.mod` (gives earlier `file=` blocks of this lesson to this one), `stdin="Asha\n24"`, `args="a b"`, `env="A=1 B=2"`, `race`, `exit=66` (what a found race returns), `vary` (output differs each time: times, addresses, map order), `stderr` (may write there), `flags="..."` for go build, `pkg=cmd/app` (folder to run; `file=` may hold folders: `file=shop/shop.go`), `novet`, `quiet` (do not show the output). The module is called `example.com/course`.
- ` ```go error="declared and not used" ` must not compile, with this text in the message. ` ```go panic="nil map" ` must stop with this panic.
- ` ```go test with=add.go ` holds test functions and runs `go test`; `args="-v"`, `args="-bench=. -benchmem"` with `vary`, `fails` when the test should fail.
- ` ```go plain ` is a fragment; the page says "not run here". Rarely.
- ` ```sh run with=... ` lines starting with `$ ` are commands and really run (go, curl, nc, openssl, psql, redis-server, redis-cli, strace); a line ending in ` &` is given 2 seconds (`pause=3`). `setup="redis-server --port 6379 --save '' --daemonize yes >/dev/null"` runs unseen first. Each example has its own network, so port 8080 is always free, and there is no internet. `go run . &` works for a server. `sh plain` is not run.
- ` ```sql run with=schema.sql ` runs in a fresh PostgreSQL 16 database after the `file=schema.sql` block; `error` when an SQL error is the point. ` ```sql run sessions with=schema.sql `: lines starting `A> ` and `B> ` are two people at once, in this order; waiting is shown.
- `text`, `json`, `http`, `yaml`, `docker`, `proto`, `mod` are only shown. A `file=go.mod` block of language `mod` is used by `with=`.

The page shows what the run printed. Never write an output by hand. When the text speaks about a result, check it against the real one. Programs that need more than about 5 seconds are too slow.

## Watch

    ::: watch Title
    ```go run
    code
    ```
    @ 2 | s, len(s) | what you see after line 2 has run
    @ 5 x3 | i, sum | after line 5 has run for the third time from here
    :::

Each step: line, Go expressions (may be empty), caption. The line must be a complete statement or end in `{`. Steps go forward in time. 3 to 6 steps. The expressions must be valid at that place.

## Scenes

` ```scene alt="What one sees, in a sentence." ` 320 wide, 230 high (change with `w=640 h=...`; the hook picture is always 320 by 230). `cap="..."` gives a caption (not for the hook). Black lines on paper. y grows downwards. Feet stand on y, usually `ground(204)` and people at 202. A figure is 120 high (head centre at y-101, radius 20), so there is room for one speech bubble above. JavaScript on one line, with these calls:

- `person(x, y, {who, look, pose, mood, say, tag, label, k})` returns `{hl, hr, head, top}` (hr: the near hand). who: mo (the machine: compiler, runtime, computer; wears a cap), asha, ravi, meera, kabir, zoya, om (a child, smaller), dev, tara. look: 'l', 'r' or nothing for the front. pose: stand point up hold give think shrug cheer stop hips carry read wave pull back both cross. mood: calm happy sad oh angry worried think asleep dizzy. `walk:true`, `run:true`, `sit:true`, `up:20` (in the air), `hr:[x,y]` puts the hand there (reach is 46). say: a speech bubble (`\n` for lines, `smono:true` code letters, `sx`, `sy` move it). tag: a name tag at the feet. label: a word under the feet (then ground at 196). k: size.
- `held(p, 'text', {fill, w, h, dx, dy})` a small box in the near hand. `string(from, to, {sag})` a string. `tag(x, y, 'name')`.
- `box(x,y,w,h,'text',{fill,mono,size,dash,r})` returns `{l,r,t,b}` (points for arrows); `crate` is an open box; `cells(x,y,['1',['2','y'],null],{cw,h,idx:true})` a row of cells; `cabinet(x,y,['"a": 1',['b','y']],{w,rh})` drawers.
- `text(x,y,'words',{size,anchor,mono,c})` (middle by default), `bubble(cx,y,'text',[tx,ty])`, `thought(x,y,w,h,'text',[fromx,fromy])`, `cloud`, `sign(x,y,'text')` on a post, `paper(x,y,w,h, 4 or 'code\nlines', {hl:2,size})`, `laptop(x,y,'text')`, `machine(x,y,w,h,'f(x)')` returns `{in,out}`.
- `arrow([x,y],[x,y],{bend,label,c,dash})`, `line(x1,y1,x2,y2)`, `path(d,{fill,c})`, `dot`, `ring(x,y,rx,ry,{fill})`, `cross(x,y)`, `tick(x,y)`, `spark(x,y)`, `door(x,y,{open,label})`, `clock(x,y,r)`, `lock(x,y,k,{open})`, `key(x,y)`, `bin(x,y)`, `gear(x,y,r)`, `glass(x,y,r)` (magnifier), `table(x,y,w)`, `belt(x,y,w)`, `steps(x,y,n,sw,sh)`, `ground(y,x1,x2)`.
- fill: w white, p paper, y the colour of the branch (what matters now), b blue, r red (wrong, lost), g green (right, a result), s sand, k black. Line and text colour c: dim soft r g b.

Text in a scene is 13 to 17 (never under 12). Leave air. Do not draw a gopher or any other known mascot or logo. The builder warns about text that leaves the picture or overlaps; look at every picture yourself as well.

## Check

    node tools/verify.mjs <ids> --show      runs the new examples and prints what they printed
    node tools/build.mjs                    warnings about drawings, broken links, examples that were not run

Then open the lesson in a browser and look at every drawing.
