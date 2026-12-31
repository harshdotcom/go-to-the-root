// Runs every example in the lessons and records exactly what happened, one file per lesson in verified/.
// The site shows those recorded results.
//   node tools/verify.mjs [lesson or branch ...]   only examples that changed (in these lessons)
//   node tools/verify.mjs --all                    everything again, and report any difference
//   node tools/verify.mjs --show                   also print what the new examples printed
// Needs Linux, Go 1.27, and for the examples that use them: a PostgreSQL 16 whose socket folder is in COURSE_PG
// (user course, no password), redis-server, openssl, curl and nc. As root, each example gets a network of its own.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, cpSync, renameSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { tmpdir, cpus } from 'node:os';
import { join, dirname } from 'node:path';
import { parts, lessonFiles } from './course.mjs';
import { allCode, exampleKey, frontmatter, wholeProgram, chunks } from './lesson.mjs';

const root = new URL('..', import.meta.url).pathname, args = process.argv.slice(2), all = args.includes('--all'), only = args.filter(a => !a.startsWith('--'));
const store = join(root, 'verified'), pg = process.env.COURSE_PG ?? '/var/run/postgresql';
const version = execFileSync('go', ['version']).toString().trim(), goroot = execFileSync('go', ['env', 'GOROOT']).toString().trim(), home = process.env.HOME;
if (!/ go1\.27\./.test(version)) { console.log(`The course was checked with Go 1.27, and this is ${version}.`); process.exit(1); }
const work = join(tmpdir(), 'gttr-' + process.pid); mkdirSync(work, { recursive: true }); mkdirSync(store, { recursive: true });
const ns = process.getuid() === 0 ? ['unshare', '-n', 'python3', join(root, 'tools/box.py')] : [];
const baseEnv = { PATH: `${goroot}/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`, HOME: home, GOCACHE: process.env.GOCACHE ?? join(home, '.cache/go-build'), GOPATH: join(home, 'go'), GOPROXY: 'off', GOFLAGS: '-mod=mod', GOTOOLCHAIN: 'local', GOTELEMETRY: 'off', LANG: 'C.UTF-8', TZ: 'UTC', TERM: 'dumb', NO_COLOR: '1', PGUSER: 'course', PGHOST: pg, PAGER: 'cat', PSQLRC: '/dev/null' };
const sh = (cmd, o = {}) => new Promise(res => {
  const full = o.net === false ? cmd : [...ns, ...cmd], p = spawn(full[0], full.slice(1), { cwd: o.cwd, detached: true, env: { ...baseEnv, ...(o.env ?? {}) } });
  let stdout = '', stderr = '', late = false; const kill = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* gone */ } };
  const t = setTimeout(() => { late = true; kill(); }, o.limit ?? 60000);
  p.stdout.on('data', d => { if (stdout.length < 2e5) stdout += d; }); p.stderr.on('data', d => { if (stderr.length < 2e5) stderr += d; });
  p.on('error', e => { clearTimeout(t); res({ code: -1, stdout, stderr: String(e) }); });
  p.on('exit', (code, sig) => { clearTimeout(t); setTimeout(() => { kill(); res({ code: late ? 'timeout' : code ?? sig, stdout, stderr }); }, 60); });
  p.stdin.on('error', () => {}); p.stdin.end(o.stdin ?? '');
});
const tidy = (s, dir) => s.replaceAll(dir + '/', '').replaceAll(dir, '~/course').replaceAll(goroot + '/src/', '').replaceAll(goroot, '/usr/local/go').replaceAll('./main.go:', 'main.go:').replaceAll(home, '~').replaceAll(root, '')
  .replace(/^# example\.com\/course\S*( \[.*\])?\n/gm, '').replace(/^exit status \d+\n?/gm, '').replace(/(^ok\s+\S+)\s+[\d.]+s/gm, '$1').replace(/(^(?:FAIL|\?)\s+example\S+)\s+[\d.]+s/gm, '$1').replace(/ \+0x[\da-f]+$/gm, '').replace(/^psql:.*?:\d+: /gm, '').replace(/[ \t]+$/gm, '');
const tidyPanic = s => { const L = s.split('\n'), at = L.findIndex(l => /^(panic:|fatal error:)/.test(l)); const out = []; for (let i = Math.max(0, at); i < L.length; i++) { if (/^\t.*\/runtime\/|^(runtime|panic)[.(]/.test(L[i])) { if (/^(runtime|panic)[.(]/.test(L[i])) i++; continue; } out.push(L[i].replace(/\(0x[\da-f?, x{}.]*\)$/, '(...)').replace(/\{?0x[\da-f]{6,}\??\}?/g, '0x...')); } return (at > 0 ? L.slice(0, at).filter(l => l && !/^exit status/.test(l)).join('\n') + '\n' : '').replace(/^\n$/, '') + out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'; };
const goMod = src => { const need = []; if (/jackc\/pgx/.test(src)) need.push(['github.com/jackc/pgx/v5', join(root, 'tools/std-in/pgx')]); if (/golang\.org\/x\/sync/.test(src)) need.push(['golang.org/x/sync', join(goroot, 'src/cmd/vendor/golang.org/x/sync')]); return `module example.com/course\n\ngo 1.27\n` + (need.length ? '\n' + need.map(([m, d]) => { if (m.endsWith('sync')) { const c = join(work, 'xsync'); if (!existsSync(c)) { cpSync(d, c, { recursive: true }); writeFileSync(join(c, 'go.mod'), `module ${m}\n\ngo 1.27\n`); } d = c; } return `require ${m} v${m.endsWith('v5') ? '5' : '0'}.0.0\nreplace ${m} => ${d}`; }).join('\n') + '\n' : ''); };

const jobs = new Map(), problems = [];
for (const f of lessonFiles()) {
  if (only.length && !only.includes(f.id) && !only.includes(f.part?.id)) continue;
  let code; try { code = allCode(frontmatter(readFileSync(f.path, 'utf8')).body); } catch (e) { problems.push(`${f.id}: ${e.message}`); continue; }
  for (const c of code) {
    if (!['go', 'sh', 'sql'].includes(c.info.lang)) continue;
    if (!c.info.mode) { problems.push(`${f.id}: block without a mode (run, error=, panic, test, plain): ${c.code.split('\n')[0]}`); continue; }
    if (c.info.mode !== 'plain') jobs.set(exampleKey(c.code, c.info), { ...c, id: f.id });
  }
}
const old = {}; for (const f of readdirSync(store)) if (/^r-.*\.json$/.test(f)) try { Object.assign(old, JSON.parse(readFileSync(join(store, f)))); } catch { /* being written */ }
const results = {}, todo = [...jobs].filter(([k]) => all || !old[k]); for (const [k] of jobs) if (old[k]) results[k] = old[k];

const PROBE = `package main

import (
	"encoding/json"
	"fmt"
	"os"
)

func __show(v any) string {
	switch x := v.(type) {
	case string:
		return fmt.Sprintf("%q", x)
	case []string:
		return fmt.Sprintf("%q", x)
	case []byte:
		return fmt.Sprintf("%q", x)
	case error:
		return x.Error()
	case fmt.Stringer:
		return x.String()
	}
	return fmt.Sprintf("%+v", v)
}

func __probe(line int, vals ...any) {
	s := []string{}
	for _, v := range vals {
		s = append(s, __show(v))
	}
	b, _ := json.Marshal(s)
	fmt.Fprintf(os.Stdout, "\\x01%d %s\\x02", line, b)
}
`;
const probe = (code, watch) => { const L = code.split('\n'), by = {}; for (const [l, , show] of watch) by[l] = [...new Set([...(by[l] ?? []), ...show])]; for (const l in by) L[l - 1] = L[l - 1].replace(/\s*\/\/.*$/, '') + `; __probe(${[l, ...by[l]].join(', ')})`; return [L.join('\n'), by]; };
const fmtCheck = async code => { // the examples must be written the way gofmt writes them
  for (const piece of /^package /m.test(code) ? [code] : chunks(code).map(c => c.lines.join('\n').trimEnd())) { const r = await sh(['gofmt'], { stdin: piece + '\n', net: false }); if (r.code !== 0) return ''; if (r.stdout.trimEnd() !== piece.trimEnd()) { const a = r.stdout.trimEnd().split('\n'), b = piece.trimEnd().split('\n'), i = a.findIndex((l, j) => l !== b[j]); return `not in gofmt form: line "${b[i]}" should be "${a[i]}"`; } } return ''; };

const sessions = async (code, db) => { // two psql programs side by side, fed in the order of the lines
  const mk = () => { const p = spawn('psql', ['-X', '-q', '-d', db, '-v', 'VERBOSITY=terse'], { env: baseEnv }), s = { p, buf: '', done: 0, sent: 0 }; const on = d => { s.buf += d; }; p.stdout.on('data', on); p.stderr.on('data', on); return s; };
  const S = { A: mk(), B: mk() }, out = [], wait = ms => new Promise(r => setTimeout(r, ms)), late = {};
  const collect = async (n, ms) => { const s = S[n], mark = `#${s.sent}#`; for (let t = 0; t < ms; t += 25) { if (s.buf.includes(mark)) { const r = s.buf.slice(0, s.buf.indexOf(mark)).trimEnd(); s.buf = s.buf.slice(s.buf.indexOf(mark) + mark.length).replace(/^\n/, ''); s.busy = false; return r; } await wait(25); } return null; };
  const show = t => t ? t.split('\n').map(l => '   ' + l.replace(/\s+$/, '')).join('\n') : '';
  for (const l of code.split('\n')) { const m = /^([AB])> (.*)$/.exec(l); if (!m) { if (l.trim()) throw new Error('a sessions line must start with A> or B>: ' + l); continue; } const [, n, q] = m, s = S[n]; if (s.busy) throw new Error(`${n} is still waiting before: ${q}`); s.sent++; s.busy = true; s.p.stdin.write(`${q}\n\\echo '#${s.sent}#'\n`); out.push(l); const r = await collect(n, 700); if (r === null) { out.push('   (waits for the other)'); } else if (r) out.push(show(r)); const o = n === 'A' ? 'B' : 'A'; if (S[o].busy) { const r2 = await collect(o, 400); if (r2 !== null) out.push(`   (${o} goes on)` + (r2 ? '\n' + show(r2) : '')); } }
  for (const s of Object.values(S)) s.p.kill('SIGKILL'); return out.join('\n') + '\n';
};
const one = async ([key, j]) => {
  const dir = join(work, key), o = j.info; mkdirSync(dir, { recursive: true });
  const write = (f, t) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t + '\n'); };
  const extra = Object.entries(o.extra ?? {}), src = [j.code, ...extra.map(e => e[1])].join('\n'), db = 'x' + key, needDb = o.lang === 'sql' || /jackc\/pgx/.test(src) || /\bpsql\b/.test(j.code);
  for (const [f, t] of extra) if (!f.endsWith('.sql') || o.lang === 'sh') write(f, f.endsWith('.go') && !/^package /m.test(t) ? wholeProgram(t) : t);
  const env = { ...Object.fromEntries((o.env ?? '').split(' ').filter(Boolean).map(x => x.split(/=(.*)/s))) };
  if (needDb) { const c = await sh(['createdb', db], { net: false }); if (c.code) { problems.push(`${j.id}: createdb: ${c.stderr}`); return; } env.PGDATABASE = db; env.DATABASE_URL = `postgres://course@localhost:5432/${db}`; for (const [f, t] of extra) if (f.endsWith('.sql')) { const q = await sh(['psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', db], { stdin: t, net: false }); if (q.code) problems.push(`${j.id}: ${f}: ${q.stderr}`); } }
  let r, watch, bad = '';
  try {
    if (o.lang === 'go') {
      const f = o.file ?? (o.mode === 'test' ? 'main_test.go' : 'main.go'); let code = j.code;
      if (o.mode !== 'error' && !o.nofmt) bad = await fmtCheck(code);
      if (o.watch) { const w = JSON.parse(o.watch), [c, by] = probe(code, w); code = c; write('zz_probe.go', PROBE); watch = { w, by }; }
      write(f, wholeProgram(code, { lines: true, test: o.mode === 'test' ? /^package (\w+)/m.exec(extra.map(e => e[1]).join('\n'))?.[1] ?? 'main' : '' })); if (!existsSync(join(dir, 'go.mod'))) write('go.mod', goMod(src).trimEnd());
      const flags = [...(o.race ? ['-race'] : []), ...(o.flags ?? '').split(' ').filter(Boolean)], pkg = './' + (o.pkg ?? (f.includes('/') ? dirname(f) : ''));
      if (o.mode === 'test') r = await sh(['go', 'test', ...flags, ...(o.args ?? '').split(' ').filter(Boolean), pkg], { cwd: dir, env });
      else {
        if (o.mode !== 'error' && !o.novet) { const v = await sh(['go', 'vet', pkg], { cwd: dir, env, net: false }); if (v.code) bad ||= 'go vet: ' + v.stderr; }
        const b = await sh(['go', 'build', ...flags, '-o', join(dir, '.bin/main'), pkg], { cwd: dir, env, net: false });
        r = b.code ? b : await sh([join(dir, '.bin/main'), ...(o.args ?? '').split(' ').filter(Boolean)], { cwd: dir, env, stdin: (o.stdin ?? '').replaceAll('\\n', '\n') + (o.stdin ? '\n' : ''), limit: 30000 });
        if (b.code && o.mode !== 'error') bad ||= 'does not build';
        if (!b.code && o.mode === 'error') bad ||= 'should not compile, but it does';
      }
    } else if (o.lang === 'sql') {
      r = o.sessions ? { code: 0, stderr: '', stdout: await sessions(j.code, db) } : await sh(['psql', '-X', '-q', '-v', 'VERBOSITY=terse', '-d', db], { stdin: j.code + '\n', net: false });
      if (!o.sessions) { if (/^ERROR/m.test(r.stderr) && !o.error) bad = 'an SQL error'; r.stdout = r.stdout + r.stderr; r.stderr = ''; }
    } else {
      if (!existsSync(join(dir, 'go.mod')) && extra.some(e => e[0].endsWith('.go'))) write('go.mod', goMod(src).trimEnd());
      // each line that starts with "$ " is a command; the transcript is what the page shows
      const cmds = j.code.split('\n').reduce((a, l) => { if (l.startsWith('$ ')) a.push(l.slice(2)); else if (a.length) a[a.length - 1] += '\n' + l; return a; }, []);
      writeFileSync(join(dir, '.run.sh'), `exec 2>&1\n${o.setup ? o.setup + '\n' : ''}` + cmds.map(c => `printf '%s\\n' '$ ${c.replaceAll("'", "'\\''")}'\n${c}${/&\s*$/.test(c) ? `\nsleep ${o.pause ?? 2}` : ''}`).join('\n') + '\n');
      r = await sh(['bash', '.run.sh'], { cwd: dir, env, limit: 90000 });
    }
  } catch (e) { r = { code: 1, stdout: '', stderr: String(e) }; bad = e.message; }
  if (needDb) await sh(['dropdb', '--force', db], { net: false });
  if (watch) { // take the probes out of the output again
    const seen = {}; let clean = '', at = 0; const got = [];
    for (const m of r.stdout.matchAll(/\x01(\d+) (.*?)\x02/gs)) { clean += r.stdout.slice(at, m.index); at = m.index + m[0].length; seen[m[1]] = (seen[m[1]] ?? 0) + 1; got.push({ line: +m[1], vals: JSON.parse(m[2]), out: clean }); }
    r.stdout = clean + r.stdout.slice(at); let i = -1;
    watch.res = watch.w.map(([l, nth, show]) => { let c = 0; for (let q = i + 1; q < got.length; q++) if (got[q].line === l && ++c === nth) { i = q; return { out: got[q].out, vals: show.map(e => got[q].vals[watch.by[l].indexOf(e)]) }; } bad ||= `watch: line ${l} x${nth} never runs after the step before it`; return { out: '', vals: [] }; });
  }
  const at = `${j.id} [${o.lang} ${o.mode}] ${j.code.split('\n').find(l => /\S/.test(l))}`;
  const out = { stdout: tidy(r.stdout, dir), stderr: o.mode === 'panic' ? tidyPanic(tidy(r.stderr, dir)) : tidy(r.stderr, dir), ...(watch ? { watch: watch.res } : {}), id: j.id };
  if (o.mode === 'error') { if (o.error !== true && !out.stderr.includes(o.error)) bad ||= `the compiler did not say "${o.error}"`; }
  else if (o.mode === 'panic') { if (r.code !== 2) bad ||= `should stop with a panic (exit ${r.code})`; else if (typeof o.panic === 'string' && !out.stderr.includes(o.panic)) bad ||= `the panic is not "${o.panic}"`; }
  else if (o.mode === 'test') { if ((r.code !== 0) !== !!o.fails) bad ||= o.fails ? 'the test should fail' : `exit ${r.code}`; if (/build failed/.test(r.stdout)) bad = 'does not build'; }
  else if (r.code !== +(o.exit ?? 0)) bad ||= `exit ${r.code}`;
  if (o.mode === 'run' && o.lang === 'go' && r.stderr && !o.stderr && !o.race) bad ||= 'wrote to stderr (add stderr if that is meant)';
  if (o.expect && !(out.stdout + out.stderr).includes(o.expect)) bad ||= `output lacks "${o.expect}"`;
  if (all && old[key] && !o.vary && (old[key].stdout !== out.stdout || old[key].stderr !== out.stderr)) bad ||= `differs from the recorded result:\n${old[key].stdout.slice(0, 400)}${old[key].stderr.slice(0, 400)}\n--- now`;
  if (bad) problems.push(`--- ${at}\n${bad}\n${out.stderr.slice(-1500)}${out.stdout.slice(-900)}`); else results[key] = out;
  rmSync(dir, { recursive: true, force: true });
};
const queue = [...todo]; await Promise.all(Array.from({ length: Math.max(2, cpus().length) }, async () => { while (queue.length) await one(queue.shift()); }));
const byId = {}; for (const [k, j] of jobs) if (results[k]) (byId[j.id] ??= {})[k] = results[k];
for (const [p, r] of Object.entries(byId)) { const f = join(store, `r-${p}.json`); writeFileSync(f + '.tmp', JSON.stringify(Object.fromEntries(Object.entries(r).sort((a, b) => a[0] < b[0] ? -1 : 1)))); renameSync(f + '.tmp', f); }
writeFileSync(join(store, 'version.json'), JSON.stringify({ version }));
if (args.includes('--show')) for (const [k, j] of todo) if (results[k]) { const r = results[k]; console.log(`\n### ${j.id}: ${j.code.split('\n').find(l => /\S/.test(l))}\n${r.stdout.slice(0, +(process.env.SHOW ?? 1200))}${r.stderr.slice(-700)}${r.watch ? r.watch.map((w, i) => `  step ${i + 1}: ${w.vals.join(' | ')}`).join('\n') : ''}`); }
rmSync(work, { recursive: true, force: true });
if (problems.length) console.log(problems.join('\n\n'));
console.log(`${version}: ${jobs.size} examples, ${todo.length} run now, ${problems.length} problems`);
if (problems.length) process.exitCode = 1;
