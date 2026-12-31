// Turns a lesson file (Markdown plus a few ::: blocks) into HTML and into its place on the map.
import { createHash } from 'node:crypto';
import { marked } from './vendor/marked.esm.js';
import { highlight } from './highlight.mjs';
import { stage } from './stage.mjs';

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plainText = s => String(s).replace(/<[^>]+>|[`*]/g, '');
export const slug = s => s.toLowerCase().replace(/<[^>]+>|&\w+;/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');

const MODES = { go: ['run', 'test', 'plain', 'panic'], sh: ['run', 'plain'], sql: ['run', 'plain'] };
export function parseFence(info) {
  const [lang = '', ...rest] = info.trim().match(/\S+="[^"]*"|\S+/g) ?? [], o = { lang };
  for (const r of rest) { const m = /^(\w+)="?([^"]*)"?$/.exec(r); if (m) o[m[1]] = m[2]; else o[r] = true; }
  if (MODES[lang]) o.mode = MODES[lang].find(m => o[m]) ?? (o.error ? 'error' : null);
  return o;
}
export const exampleKey = (code, o) => createHash('sha256').update(JSON.stringify([o.lang, code, o.mode, o.error ?? '', o.args ?? '', o.stdin ?? '', o.race ?? '', o.flags ?? '', o.env ?? '', o.watch ?? '', o.setup ?? '', o.extra ?? {}])).digest('hex').slice(0, 16);

// ---- short programs: a lesson may show only the lines that matter; the rest is added for the run and for the Copy button ----
const STD = { fmt: 'fmt', os: 'os', io: 'io', strings: 'strings', strconv: 'strconv', errors: 'errors', time: 'time', sync: 'sync', context: 'context', slices: 'slices', maps: 'maps', math: 'math', sort: 'sort', bytes: 'bytes', bufio: 'bufio', cmp: 'cmp', iter: 'iter', runtime: 'runtime', unicode: 'unicode', log: 'log', net: 'net', reflect: 'reflect', regexp: 'regexp', unsafe: 'unsafe', testing: 'testing', json: 'encoding/json', http: 'net/http', httptest: 'net/http/httptest', rand: 'math/rand/v2', atomic: 'sync/atomic', utf8: 'unicode/utf8', slog: 'log/slog', url: 'net/url', sql: 'database/sql', binary: 'encoding/binary', hex: 'encoding/hex', base64: 'encoding/base64', sha256: 'crypto/sha256', hmac: 'crypto/hmac', subtle: 'crypto/subtle', filepath: 'path/filepath', netip: 'net/netip', debug: 'runtime/debug', synctest: 'testing/synctest', uuid: 'uuid', signal: 'os/signal', exec: 'os/exec', tls: 'crypto/tls', template: 'html/template', heap: 'container/heap', pbkdf2: 'crypto/pbkdf2', errgroup: 'golang.org/x/sync/errgroup', fs: 'io/fs', big: 'math/big', maphash: 'hash/maphash', syscall: 'syscall' };
// splits a snippet into top-level declarations and the lines of main, and remembers the line numbers
export function chunks(code) {
  const L = code.split('\n'), out = []; let cur = null;
  const push = (top, i) => { if (!cur || cur.top !== top || top === 'decl') { cur = { top, at: i + 1, lines: [] }; out.push(cur); } };
  for (let i = 0; i < L.length; i++) {
    if (/^(func [\w(]|type )/.test(L[i]) || (/^\/\//.test(L[i]) && (() => { let j = i; while (/^\/\//.test(L[j] ?? '')) j++; return /^(func [\w(]|type )/.test(L[j] ?? ''); })())) {
      push('decl', i); while (/^\/\//.test(L[i])) cur.lines.push(L[i++]);
      cur.lines.push(L[i]); if (/[({]$/.test(L[i].replace(/\s*\/\/.*$/, ''))) while (++i < L.length) { cur.lines.push(L[i]); if (/^[)}]/.test(L[i])) break; }
      cur = null; continue;
    }
    if (!L[i].trim() && !cur) continue;
    push('main', i); cur.lines.push(L[i]);
  }
  return out;
}
export function wholeProgram(code, { lines = false, test = '' } = {}) {
  if (/^package /m.test(code)) return code;
  const c = chunks(code), bare = code.replace(/`[^`]*`|"(?:\\.|[^"\\\n])*"/g, '""').replace(/\/\/.*$/gm, '');
  const locals = new Set([...bare.matchAll(/\b(\w+)(?:, \w+)* :=|\bfunc \(?(\w+) |[(,] ?(\w+) \*?\[?\]?[\w.]+(?=[,)])/g)].flatMap(m => [m[1], m[2], m[3]]));
  const imps = [...new Set([...bare.matchAll(/(?<![\w.)\]])([a-z]\w*)\.[A-Z]/g)].map(m => m[1]))].filter(p => STD[p] && !locals.has(p)).map(p => STD[p]).sort();
  const at = k => lines ? `//line main.go:${k.at}\n` : '', main = c.filter(k => k.top === 'main'), decl = c.filter(k => k.top === 'decl');
  let s = `package ${test || 'main'}\n` + (imps.length === 1 ? `\nimport "${imps[0]}"\n` : imps.length ? `\nimport (\n${imps.map(i => `\t"${i}"\n`).join('')})\n` : '');
  for (const d of decl) s += '\n' + at(d) + d.lines.join('\n').trimEnd() + '\n';
  if (!test && !/^func main\(\)/m.test(code)) s += `\nfunc main() {\n${main.map(k => at(k) + k.lines.join('\n').trimEnd().split('\n').map(l => l && !lines ? '\t' + l : l).join('\n')).join(lines ? '\n' : '\n\n')}\n}\n`;
  return s;
}

// Split a file into prose, fences and ::: blocks.
export function split(src) {
  const out = [], L = src.split('\n'); let buf = [];
  const flush = () => { if (buf.join('').trim()) out.push({ kind: 'md', text: buf.join('\n') }); buf = []; };
  for (let i = 0; i < L.length; i++) {
    const f = /^```(.*)$/.exec(L[i]);
    if (f) { flush(); const code = []; while (++i < L.length && !/^```\s*$/.test(L[i])) code.push(L[i]); out.push({ kind: 'code', info: parseFence(f[1]), code: code.join('\n') }); continue; }
    const c = /^::: (\w+)\s*(.*)$/.exec(L[i]);
    if (c) {
      flush(); const body = []; let depth = 1, fence = false;
      while (++i < L.length) {
        if (/^```/.test(L[i])) fence = !fence;
        if (!fence && /^::: \w/.test(L[i])) depth++;
        if (!fence && /^:::\s*$/.test(L[i]) && --depth === 0) break;
        body.push(L[i]);
      }
      if (depth) throw new Error(`unclosed ::: ${c[1]} ${c[2]}`);
      out.push({ kind: 'block', type: c[1], title: c[2], body: body.join('\n') }); continue;
    }
    buf.push(L[i]);
  }
  flush(); return out;
}
const halves = body => { // split on a top-level --- line
  const L = body.split('\n'); let fence = false, depth = 0;
  for (let i = 0; i < L.length; i++) {
    if (/^```/.test(L[i])) fence = !fence;
    if (!fence && /^::: \w/.test(L[i])) depth++; if (!fence && /^:::\s*$/.test(L[i])) depth--;
    if (!fence && !depth && L[i] === '---') return [L.slice(0, i).join('\n'), L.slice(i + 1).join('\n')];
  }
  return [body, ''];
};
// "@ 3 x2 | s, len(s) | caption": what to look at after line 3 has run for the second time
export const watchOf = body => { const segs = body.split(/^@ /m), c = split(segs[0]).find(x => x.kind === 'code'); return { c, steps: segs.slice(1).map(t => { const p = t.trim().split('|'), [w, x] = p[0].trim().split(/\s+x/); return { line: +w, nth: +(x ?? 1), show: splitExprs(p[1] ?? ''), cap: p.slice(2).join('|').trim() }; }) }; };
function splitExprs(s) { const out = []; let d = 0, cur = '', q = ''; for (const ch of s.trim()) { if (q) { if (ch === q) q = ''; } else if (/["'`]/.test(ch)) q = ch; else if (/[([{]/.test(ch)) d++; else if (/[)\]}]/.test(ch)) d--; if (ch === ',' && !d && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; }

// Every code block of a lesson. "with=shop.go" hands an earlier block of the same lesson to this one as a file.
export function allCode(src) {
  const r = [], files = {};
  const walk = t => { for (const s of split(t)) {
    if (s.kind === 'code') { link(s, files); r.push(s); }
    if (s.kind === 'block') { if (s.type === 'watch') { const w = watchOf(s.body); w.c.info.watch = JSON.stringify(w.steps.map(x => [x.line, x.nth, x.show])); link(w.c, files); r.push(w.c); } else for (const h of halves(s.body)) walk(h); } } };
  walk(src); return r;
}
export function link(s, files) {
  if (s.info.with) s.info.extra = Object.fromEntries(s.info.with.split(',').map(f => { if (files[f] === undefined) throw new Error(`with=${f}: no earlier block has file=${f}`); return [f, files[f]]; }));
  if (s.info.file) files[s.info.file] = s.code;
}

export function renderer({ id, results, warn, sims = {} }) {
  let used = new Set(); let n = 0; const quizzes = [], toc = [], problems = [], tasks = [], scenes = [], errors = [], files = {}; let why = '';
  const fixLinks = h => h.replace(/href="@([\w-]+)(#[\w-]+)?"/g, (m, a, b) => `href="${a}.html${b ?? ''}"`).replace(/<a href="mailto:[^"]*">([^<]*)<\/a>/g, '$1').replace(/<a href="(https?:[^"]+)"/g, '<a href="$1" rel="noopener"');
  const inline = s => fixLinks(marked.parseInline(s));
  const md = s => fixLinks(marked.parse(s.replace(/^## (.+)$/gm, (m, t) => { const p = t.split(' | ').map(x => x.trim()); const a0 = slug(p[1] ?? p[0]) || slug(p[0]); toc.push({ a: toc.some(x => x.a === a0) ? a0 + '-2' : a0, t: inline(p[0]), key: p[1] ? inline(p[1]) : '', say: p[2] ? inline(p[2]) : '' }); return `## ${p[0]}`; })))
    .replace(/<h2>(.*?)<\/h2>/g, (m, t) => `<h2 id="${toc[k++].a}">${t}</h2>`).replace(/<h3>(.*?)<\/h3>/g, (m, t) => `<h3 id="${slug(t)}">${t}</h3>`)
    .replace(/<th[^>]*><\/th>/g, '<td></td>').replace(/<table>/g, '<div class="scroll"><table>').replace(/<\/table>/g, '</table></div>');
  let k = 0;
  const result = (code, o) => {
    if (!o.mode || o.mode === 'plain') return null;
    const r = results[exampleKey(code, o)];
    if (!r) { problems.push(`${id}: not run yet: ${code.split('\n').slice(0, 2).join(' / ')}`); return null; }
    return r;
  };
  const scene = s => {
    const o = s.info, svg = stage(s.code, { w: +(o.w ?? 320), h: +(o.h ?? 230), name: `${id} scene ${++n}`, alt: o.alt ?? '' }, warn);
    if (!o.alt) warn(`${id}: scene ${n} has no alt text`);
    scenes.push({ svg, alt: o.alt ?? '' }); return svg;
  };
  const box = (t, text, cls = '', lang = 'text') => `<div class="out ${cls}"><p>${t}</p><pre tabindex="0"><code>${highlight(text, lang)}</code></pre></div>`;
  const outBox = (r, o) => {
    if (!r || o.lang === 'sh' || o.quiet) return '';
    if (o.lang === 'sql') return r.stdout.trim() ? box('PostgreSQL answers', r.stdout.trimEnd()) : '';
    const out = r.stdout.trimEnd(), er = r.stderr.trimEnd();
    if (o.mode === 'error') return box('The compiler says', er, 'err');
    if (o.mode === 'panic') return (out ? box('Output', out) : '') + box('The program stops with', er, 'err');
    return (out.trim() ? box(o.stdin ? 'Output, with this typed in: ' + esc(o.stdin.split('\\n').filter(Boolean).join(', ')) : o.vary ? 'Output (yours will differ)' : 'Output', out) : '') + (er.trim() ? box(o.race ? 'The race detector says' : 'Printed to stderr', er, o.race ? 'err' : '') : '');
  };
  const NAMES = { go: 'Go', sh: 'Terminal', http: 'HTTP', json: 'JSON', docker: 'Dockerfile', yaml: 'YAML', sql: 'SQL', proto: 'Protocol Buffers', mod: 'go.mod' };
  const codeHtml = (s, r, { hide } = {}) => {
    const o = s.info, marks = new Set((o.hl ?? '').split(',').flatMap(x => { const [a, b] = x.split('-').map(Number); return a ? Array.from({ length: (b || a) - a + 1 }, (_, i) => a + i) : []; }));
    const badge = hide ? '' : o.mode === 'error' ? '<em class="bad">does not compile</em>' : o.mode === 'panic' ? '<em class="bad">stops with a panic</em>' : o.unsafe ? '<em class="bad">wrong on purpose</em>' : o.mode === 'plain' ? used.has(o.file) ? '' : '<em>not run here</em>' : '';
    const shown = (o.lang === 'sh' && r) || o.sessions ? (r?.stdout ?? s.code).trimEnd() : s.code;
    const whole = o.lang === 'go' && o.mode && o.mode !== 'plain' && !/^package /m.test(s.code) && !o.file ? wholeProgram(s.code, { test: o.mode === 'test' ? /^package (\w+)/m.exec(Object.values(o.extra ?? {}).join('\n'))?.[1] ?? 'main' : '' }) : '';
    return `<div class="code${o.type ? ' typeit' : ''}" data-lang="${o.lang}"><div class="bar"><span>${esc(o.file ?? NAMES[o.lang] ?? '')}</span>${badge}<span class="acts"><button type="button" class="copy"${whole ? ` data-all="${esc(whole)}"` : ''}>${whole ? 'Copy program' : 'Copy'}</button></span></div><pre tabindex="0"><code>${highlight(shown, o.sessions ? 'sessions' : o.lang, marks)}</code></pre></div>`;
  };
  const code = (s, { hide } = {}) => {
    const o = s.info;
    if (o.lang === 'scene') return { html: `<figure class="panel one"${o.w ? ` data-w="${o.w}"` : ''}>${scene(s)}${o.cap ? `<figcaption>${inline(o.cap)}</figcaption>` : ''}</figure>`, out: '' };
    link(s, files);
    const r = result(s.code, o), out = o.sessions ? '' : outBox(r, o);
    if (r && ['error', 'panic'].includes(o.mode)) errors.push([o.mode, r.stderr]);
    return { html: codeHtml(s, r, { hide }) + (hide ? '' : out), out };
  };
  const seq = (src, opts) => {
    let html = '', outs = '';
    for (const s of split(src)) {
      if (s.kind === 'md') html += md(s.text);
      else if (s.kind === 'code') { const c = code(s, opts); html += c.html; if (opts?.hide) outs += c.out; }
      else html += block(s);
    }
    return { html, outs };
  };
  const block = s => {
    const [a, b] = halves(s.body);
    switch (s.type) {
      case 'why': why = seq(s.body).html; return '';
      case 'predict': case 'exercise': {
        const ex = s.type === 'exercise', q = seq(a, { hide: true }), ans = seq(b);
        tasks.push([s.type, inline(s.title)]);
        return `<section class="try ${s.type}"><h3><span class="kind">${ex ? 'Exercise' : 'Predict'}<i>: </i></span>${inline(s.title)}</h3>${q.html}<details><summary>${ex ? 'Show a solution' : 'Show what happens'}</summary><div>${q.outs}${ans.html}</div></details></section>`;
      }
      case 'quiz': {
        const items = [], rest = [];
        for (const l of a.split('\n')) { const m = /^- \[( |x)\] (.*)$/.exec(l); m ? items.push([m[1] === 'x', m[2]]) : rest.push(l); }
        if (items.filter(i => i[0]).length !== 1) warn(`${id}: quiz "${s.title}" needs exactly one right answer`);
        const qid = `${id}-q${quizzes.length + 1}`, extra = seq(rest.join('\n'), { hide: true }).html, w = seq(b).html;
        const html = `<section class="quiz" id="${qid}"><h3>${inline(s.title)}</h3>${extra}<div class="opts">${items.map(([ok, t]) => `<button type="button"${ok ? ' data-ok' : ''}>${inline(t)}</button>`).join('')}</div><div class="why" hidden aria-live="polite">${w}</div><noscript>${w}</noscript></section>`;
        quizzes.push({ qid, html }); return html;
      }
      case 'watch': {
        // steps with the real values, taken while the program ran
        const w = watchOf(s.body); w.c.info.watch = JSON.stringify(w.steps.map(x => [x.line, x.nth, x.show])); link(w.c, files);
        const r = result(w.c.code, w.c.info); if (!r) return '';
        const fig = split(s.body.split(/^@ /m)[0]).filter(x => x.kind === 'md').map(x => md(x.text)).join('');
        let before = {}, seen = '';
        const steps = w.steps.map((st, i) => { const v = r.watch[i], now = v.out.slice(seen.length).trimEnd(); seen = v.out; const rows = st.show.map((e, j) => { const x = v.vals[j], ch = i > 0 && before[e] !== x; before[e] = x; return `<tr${ch ? ' class="new"' : ''}><th scope="row"><code>${esc(e)}</code></th><td><code>${esc(x)}</code></td></tr>`; }).join('');
          return `<div class="tr-step" data-line="${st.line}"${i ? '' : ' data-on'}>${rows ? `<table class="w">${rows}</table>` : ''}${now ? `<p class="pr"><span>printed</span> <code>${esc(now)}</code></p>` : ''}<p><b>Step ${i + 1}.</b> ${inline(st.cap)}</p></div>`; }).join('');
        return `<section class="trace" aria-label="${esc(plainText(s.title))}"><h3>${inline(s.title)}</h3>${fig}<div class="tr-grid"><div class="code" data-lang="go"><pre tabindex="0"><code>${highlight(w.c.code, 'go')}</code></pre></div><div><div class="tr-steps">${steps}</div><div class="tr-nav"><button type="button" data-d="-1">Back</button><span aria-live="polite">Step 1 of ${w.steps.length}</span><button type="button" data-d="1">Next step</button></div></div></div></section>`;
      }
      case 'steps': { // numbered moves between two or more places, for a protocol or a flow
        return `<section class="flow">${s.title ? `<h3>${inline(s.title)}</h3>` : ''}${seq(s.body).html}</section>`;
      }
      case 'sim': { const [name, ...t] = s.title.split(' '); if (!sims[name]) warn(`${id}: no sim called ${name}`); return `<section class="sim" data-sim="${name}"><h3><span class="kind">Try it<i>: </i></span>${inline(t.join(' '))}</h3>${seq(s.body).html}<div class="sim-ui"></div><noscript><p>This one needs JavaScript.</p></noscript></section>`; }
      case 'deep': return `<details class="deep"><summary>Going deeper: ${inline(s.title)}</summary><div>${seq(s.body).html}</div></details>`;
      case 'idea': return `<aside class="idea"><p class="tag">${inline(s.title || 'The rule')}</p>${seq(s.body).html}</aside>`;
      case 'trap': return `<aside class="trap"><p class="tag">${inline(s.title || 'Watch out')}</p>${seq(s.body).html}</aside>`;
      case 'note': return `<aside class="note"><p class="tag">${inline(s.title || 'Note')}</p>${seq(s.body).html}</aside>`;
      default: throw new Error(`${id}: unknown block ${s.type}`);
    }
  };
  // the first block of a lesson is its picture on the map
  const render = src => { used = new Set(allCode(src).flatMap(c => (c.info.with ?? '').split(','))); let s = split(src), hook = ''; if (s[0]?.kind === 'code' && s[0].info.lang === 'scene') { hook = scene(s[0]); s = s.slice(1); src = src.replace(/^\s*```scene[^\n]*\n[\s\S]*?\n```\n/, ''); } const html = seq(src).html; return { hook, html, why }; };
  return { render, inline, quizzes, toc, problems, tasks, scenes, errors };
}
export function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text), o = {};
  if (m) for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i < 0) continue; const v = l.slice(i + 1).trim(); o[l.slice(0, i).trim()] = /^".*"$/.test(v) ? v.slice(1, -1).replace(/\\"/g, '"') : v; }
  return { meta: o, body: m ? text.slice(m[0].length) : text };
}
