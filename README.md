# Go to the Root

Go and backend engineering from first principles, laid out as one mind map: ten branches,
three limbs on each, four lessons on a limb, and four closing lessons. Seven basic facts are
the roots, and every lesson says which of them it answers to. There is a map to fold, cover and
redraw, a small map in every lesson, spaced review, two summary pages, a glossary and an error
decoder. It is a plain static site: no server, no tracking, and nothing to install to build it
except Node.

## Look at it

```sh
node tools/build.mjs
```

Then open `dist/index.html` in a browser. Node 20 or newer is enough.
`node tools/build.mjs --single` also writes `dist-single/index.html`, the whole course in one file.

## Put it on GitHub Pages

1. Make a repository on GitHub. On a free plan it has to be public.
2. In the repository, open **Settings**, then **Pages**, and set **Source** to **GitHub Actions**.
3. Push this folder to the `main` branch.

The workflow in `.github/workflows/deploy.yml` builds the site and publishes it. Every later push
updates it. All links are relative, so it works under any repository name and any domain.
**Anyone on the internet can open a GitHub Pages site**, also when its repository is private.
The small `index.html` in this folder is only shown while GitHub publishes.

## Change a lesson

| Folder | What is in it |
| --- | --- |
| `content/` | The lessons, in Markdown. `AUTHORING.md` says how one is written |
| `tools/course.mjs` | The whole map: branches, limbs, lessons, roots |
| `tools/mapdraw.mjs` | Draws the tree, the map and the small maps from the lessons |
| `tools/stage.mjs` | The figures and props: every drawing is a few lines of code |
| `assets/` | The look, the script, the small simulators and the fonts |
| `verified/` | What every example really printed |

After you change an example, run the checker, then the build:

```sh
node tools/verify.mjs            # runs what changed
node tools/verify.mjs --all      # runs everything again
node tools/build.mjs
```

The checker needs Linux, Go 1.27, `curl`, `nc`, `openssl`, `redis-server`, and a PostgreSQL 16 with
a role `course`; `COURSE_PG` is the folder of its socket. The build stops if an example was not run,
or if a link inside the site is broken.

## What was run, and how

The recorded results come from Go 1.27.5 and PostgreSQL 16 on Linux. Blocks marked "not run here"
on the pages were not run. The database examples in Go import the `pgx` driver, but the machine that
checked the course could not download Go modules. They ran through the small stand-in driver in
`tools/std-in/pgx`, against a real PostgreSQL.

See `LICENSES.md` for the fonts and libraries.
