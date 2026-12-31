// Builds the whole site with plain Node, no packages to install.
//   node tools/build.mjs            the site, one page per lesson, into dist/
//   node tools/build.mjs --single   also one self-contained file, dist-single/index.html
//   node tools/build.mjs --draft    allow lessons and examples that are not there yet
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { site, parts, branches, crown, roots, refs, start, lessonFiles } from './course.mjs';
import { renderer, frontmatter, allCode, esc, slug } from './lesson.mjs';
import * as map from './mapdraw.mjs';

const root = new URL('..', import.meta.url).pathname, dist = join(root, 'dist'), read = f => readFileSync(join(root, f), 'utf8');
const verified = { ...JSON.parse(read('verified/version.json')), examples: {} };
for (const f of readdirSync(join(root, 'verified'))) if (/^r-.*\.json$/.test(f)) Object.assign(verified.examples, JSON.parse(read('verified/' + f)));
const warnings = [], problems = [], warn = m => warnings.push(m), appJs = read('assets/app.js'), simsJs = read('assets/sims.js');
const sims = Object.fromEntries([...simsJs.matchAll(/^  (\w+)\(ui\)/gm)].map(m => [m[1], 1]));
const plain = h => h.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const total = Object.values(verified.examples).filter(e => !/no test files\]\s*$/.test(e.stdout)).length, goV = verified.version.split(' ')[2].replace('go', 'Go ');

// ---- read the lessons ----
const pages = [], quizzes = [], errs = [];
for (const f of lessonFiles()) {
  const { meta, body } = frontmatter(readFileSync(f.path, 'utf8'));
  const r = renderer({ id: f.id, results: verified.examples, warn, sims });
  const { hook, html, why } = r.render(body.replaceAll('{{go}}', goV).replaceAll('{{examples}}', String(total)));
  problems.push(...r.problems);
  if (!meta.title || !meta.lead) problems.push(`${f.id}: needs a title and a lead`);
  const pairs = (s, sep) => (s ?? '').split(';').map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf(sep); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; });
  pages.push({ ...f, ...meta, title: r.inline(esc(meta.title)), lead: r.inline(meta.lead), hook: meta.hook ? r.inline(meta.hook) : '', key: meta.key ?? meta.title, hookSvg: hook, why, html, toc: r.toc, rootIds: (meta.roots ?? '').split(',').map(x => x.trim()).filter(Boolean), links: pairs(meta.links, ':').map(([a, b]) => [a, r.inline(b)]), terms: pairs(meta.terms, '=').map(([a, b]) => [a, r.inline(b)]), docs: (meta.docs ?? '').split(';').filter(x => x.trim()).map(x => x.split(' | ').map(y => y.trim())), scenes: r.scenes.length, runs: allCode(body).filter(c => c.info.mode && c.info.mode !== 'plain').length });
  for (const q of r.quizzes) quizzes.push({ ...q, id: f.id });
  for (const e of r.errors) errs.push([f.id, ...e]);
}
const by = Object.fromEntries(pages.map(p => [p.id, p])), title = Object.fromEntries(pages.map(p => [p.id, plain(p.title)])), partOf = {}; for (const b of parts) for (const id of b.lessons) partOf[id] = b;
const order = [...start, ...parts.flatMap(p => p.lessons)].filter(id => by[id]), lessons = pages.filter(p => p.kind === 'lesson');
const draft = process.argv.includes('--draft');
for (const id of [...start, ...parts.flatMap(p => p.lessons)]) if (!by[id]) (draft ? warnings : problems).push(`no lesson yet: ${id}`);
const style = b => ` style="${map.col(b)}"`;

// ---- connections go both ways ----
const back = {}; for (const p of pages) for (const [id, why] of p.links) { if (!by[id]) { if (!draft) problems.push(`${p.id}: links to ${id}`); continue; } if (!by[id].links.some(l => l[0] === p.id)) (back[id] ??= []).push([p.id, why]); }

// ---- pages ----
const nav = cur => {
  const cb = partOf[cur];
  return `<p class="ref"><a href="map.html"${cur === 'map' ? ' aria-current="page"' : ''}>The map</a></p><details${!cb ? ' open' : ''}><summary>Before you start</summary><ol>${start.filter(id => by[id]).map(id => `<li data-id="${id}"><a href="${id}.html"${id === cur ? ' aria-current="page"' : ''}>${by[id].title}</a></li>`).join('')}</ol></details>` + parts.map(b => `<details class="br"${style(b)}${b === cb ? ' open' : ''}><summary><i class="dot"></i>${b.title}</summary><ol>${b.lessons.filter(id => by[id]).map(id => `<li data-id="${id}"><a href="${id}.html"${id === cur ? ' aria-current="page"' : ''}>${by[id].title}</a></li>`).join('')}</ol></details>`).join('')
    + `<p class="ref">${refs.slice(1).map(([id, t]) => `<a href="${id}.html"${cur === id ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</p>`; };
const lessonBody = p => {
  const i = order.indexOf(p.id), prev = by[order[i - 1]], next = by[order[i + 1]], b = partOf[p.id];
  const where = b ? `<nav class="where" aria-label="Where you are on the map"><a href="map.html">Map</a><span><a href="branch-${b.n}.html">${b.title}</a></span><span>${p.limb}</span><span aria-current="true">${p.key}</span></nav>` : `<p class="where">${p.kind === 'start' ? 'Before you start' : 'Reference'}</p>`;
  const links = [...p.links.filter(l => by[l[0]]).map(l => [...l, 0]), ...(back[p.id] ?? []).slice(0, 4).map(l => [...l, 1])];
  const redraw = b ? `<section class="redraw" id="redraw"><h2>Draw it again</h2><p>Close your eyes for a moment, or better, take paper. Write <b>${p.key}</b> in the middle and draw its ${['', '', 'two', 'three', 'four'][p.toc.length]} branches. Then say what belongs to each word, and only then uncover it.</p><ol class="rc">${p.toc.map(t => `<li data-t="${p.id}~${t.a}"><b>${t.key}</b><div class="ans">${t.say}</div></li>`).join('')}</ol>${p.hook ? `<p class="hook"><b>The picture to keep:</b> ${p.hook}</p>` : ''}</section>` : '';
  const conn = links.length ? `<section class="conn"><h2>Where it connects</h2><ul>${links.map(([id, w]) => `<li class="br"${style(partOf[id] ?? crown)}><a href="${id}.html"><b>${by[id].key}</b><span>${w.replace(/<\/?a[^>]*>/g, '')}</span></a></li>`).join('')}</ul></section>` : '';
  const facts = p.rootIds.length ? `<p class="facts">Grows from: ${p.rootIds.map(x => { const r = roots.find(q => q.id === x); return r ? `<a href="seven-roots.html#${x}">${r.t.toLowerCase().replace(/^it is/, 'it is')}</a>` : ''; }).join(', ')}</p>` : '';
  return `<article data-id="${p.id}" class="${b ? 'br' : ''}${p.kind === 'ref' ? ' refp' : ''}"${b ? style(b) : ''}><header class="lh">${where}<h1>${p.title}</h1><p class="lead">${p.lead}</p></header>${b ? map.miniMap(p) : ''}<div class="lb${p.kind === 'ref' ? ' full' : ''}">${p.toc.length > 2 ? `<nav class="toc" aria-label="On this page">${p.why ? '<a href="#why-it-exists">Why</a>' : ''}${p.toc.map(t => `<a href="#${t.a}">${t.key || t.t}</a>`).join('')}${b ? '<a href="#redraw">Draw it again</a>' : ''}</nav>` : ''}<div class="lt">${p.why ? `<section class="root0"><h2 id="why-it-exists">Why it exists</h2>${p.why}${facts}</section>` : ''}${p.html}
${redraw}${conn}${p.docs.length ? `<p class="docs">Read more at the source: ${p.docs.map(([t, u]) => `<a href="${esc(u)}" rel="noopener">${esc(t)}</a>`).join(', ')}</p>` : ''}${p.kind === 'ref' ? '' : `<footer class="lf"><button type="button" class="done" aria-pressed="false">Mark this lesson as done</button><div class="pn">${prev ? `<a rel="prev" href="${prev.id}.html"><small>Previous</small>${prev.title}</a>` : ''}${next ? `<a rel="next" href="${next.id}.html"><small>Next</small>${next.title}</a>` : ''}</div></footer>`}</div></div></article>`;
};
const branchPage = (b, i) => { const prev = parts[i - 1], next = parts[i + 1]; return `<article class="chap br"${style(b)}><header class="lh"><p class="where">${b === crown ? 'After the ten branches' : `Branch ${b.n} of 10, ${b.side === 'go' ? 'Go' : 'backend'}`}</p><h1>${b.title}</h1><p class="lead">${b.blurb}</p><div class="go"><a class="btn" href="${b.lessons[0]}.html">Start this branch</a><p class="prog" data-part="${b.lessons.join(' ')}">${b.lessons.length} lessons</p></div></header>
<div class="tools1"><button type="button" class="blank" aria-pressed="false">Cover the words</button><p>Cover everything, say what is on the branch, then press a word to see it.</p></div>${map.branchMap(b, by)}
<h2 class="ph">The pictures</h2>${b.limbs.map(([t, ids]) => `<section class="cg"><h3>${t}</h3><ol class="cards">${ids.map(id => by[id]).filter(Boolean).map(p => `<li data-id="${p.id}"><a href="${p.id}.html"><span class="panel">${p.hookSvg}</span><b>${p.title}</b></a><p>${p.hook}</p></li>`).join('')}</ol></section>`).join('')}
<div class="pn">${prev ? `<a rel="prev" href="branch-${prev.n}.html"><small>Before</small>${prev.title}</a>` : ''}${next ? `<a rel="next" href="branch-${next.n}.html"><small>Next</small>${next.title}</a>` : ''}</div></article>`; };
const mapPage = `<article class="mapp"><header class="lh"><h1>The map</h1><p class="lead">One half is Go, the other half is the backend. Ten branches, three limbs on each, four lessons on a limb. No fork has more than four ways, except the first.</p></header>
<div class="mtools"><div class="seg" role="group" aria-label="How much to show"><button type="button" data-l="1">Limbs</button><button type="button" data-l="2" aria-pressed="true">Lessons</button><button type="button" data-l="3">Every twig</button></div><button type="button" class="blank" aria-pressed="false">Cover the words</button><div class="rootf"><span id="rootl">Light up what grows from</span><select id="rootsel" aria-labelledby="rootl"><option value="">no root</option>${roots.map(r => `<option value="${r.id}">${r.t}</option>`).join('')}</select></div></div>${map.fullMap(by)}</article>`;
const rootsHtml = `<div class="rl">${roots.map((r, i) => `<section id="${r.id}"><h2>${r.t}</h2><p>${r.d}</p><ul>${lessons.filter(p => p.rootIds.includes(r.id)).map(p => `<li class="br"${style(partOf[p.id])} data-id="${p.id}"><a href="${p.id}.html">${p.key}</a></li>`).join('')}</ul></section>`).join('')}</div>`;
if (by['seven-roots']) by['seven-roots'].html = by['seven-roots'].html.replace(/<p>{{roots}}<\/p>/, () => rootsHtml);
const review = `<article class="review"><header class="lh"><h1>Review</h1><p class="lead">Memory fades unless you use it. Here the twigs and the questions of your finished lessons come back at growing gaps. What you knew comes back later, what you missed comes back today.</p></header>
<div class="rv-tools"><label for="rv-scope">Ask me about</label><select id="rv-scope"><option value="done">lessons I have finished</option><option value="all">everything</option>${parts.map(p => `<option value="${p.n}">${p.title}</option>`).join('')}</select><span id="rv-count" aria-live="polite"></span></div><div id="rv-card"></div><noscript><p>This page needs JavaScript. The same questions are in each lesson.</p></noscript></article>`;
// glossary and error decoder come from the lessons, so they cannot drift apart from them
const terms = pages.flatMap(p => p.terms.map(([w, m]) => [w, m, p])).sort((a, b) => a[0].toLowerCase() < b[0].toLowerCase() ? -1 : 1);
const glossary = `<article class="refp"><header class="lh"><h1>Glossary</h1><p class="lead">${terms.length} words, each with the lesson that explains it.</p></header><dl class="gl">${terms.map(([w, m, p]) => `<div><dt>${w}</dt><dd>${m} <a class="br"${partOf[p.id] ? style(partOf[p.id]) : ''} href="${p.id}.html">${p.key}</a></dd></div>`).join('')}</dl></article>`;
const errRows = (kind, clean) => { const seen = new Set(); return errs.filter(e => e[1] === kind).map(([id, , t]) => [id, clean(t)]).filter(([, t]) => t && !seen.has(t) && seen.add(t)).sort((a, b) => a[1].toLowerCase() < b[1].toLowerCase() ? -1 : 1).map(([id, t]) => `<li><code>${esc(t)}</code><a class="br"${style(partOf[id] ?? crown)} href="${id}.html">${by[id].title}</a></li>`).join(''); };
const errors = `<article class="refp"><header class="lh"><h1>Error decoder</h1><p class="lead">Real messages from the examples of this course. Find yours, then open the lesson that explains it. Names and numbers will differ.</p></header><h2>The compiler says</h2><ul class="er1">${errRows('error', t => (/main\.go:\d+(?::\d+)?: (.*)/.exec(t) ?? /\.go:\d+(?::\d+)?: (.*)/.exec(t) ?? [, t.split('\n')[0]])[1])}</ul><h2>The program stops with</h2><ul class="er1">${errRows('panic', t => (/^((?:panic|fatal error): .*)/m.exec(t) ?? [, ''])[1])}</ul></article>`;
const src = order.concat(['go-sheet', 'backend-sheet']).map(id => by[id]).filter(Boolean).map(p => [p, [...new Map([...p.docs.map(([t, u]) => [u, t]), ...[...(p.why + p.html).matchAll(/<a href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(m => [m[1].replace(/&amp;/g, '&'), plain(m[2])])])]]).filter(x => x[1].length);
const sourceCount = new Set(src.flatMap(x => x[1].map(l => l[0]))).size;
const sources = `<article class="refp"><header class="lh"><h1>Sources</h1><p class="lead">The pages behind each lesson, ${sourceCount} in all. When this course and the official documentation differ, trust the documentation.</p></header>${src.map(([p, l]) => `<h2 class="h3"><a href="${p.id}.html">${p.title}</a></h2><ul>${l.map(([u, t]) => `<li><a href="${esc(u)}" rel="noopener">${esc(t)}</a> <small>${esc(new URL(u).hostname.replace(/^www\./, ''))}</small></li>`).join('')}</ul>`).join('')}</article>`;
const home = read('content/home.html').replace(/\{\{(\w+)\}\}/g, (m, k) => ({
  treeWide: () => map.treeWide(title), treeTall: () => map.treeTall(title), lessons: () => lessons.length, examples: () => total, drawings: () => pages.reduce((a, p) => a + p.scenes, 0), sources: () => sourceCount, go: () => goV,
  mini: () => `<div class="br"${style(partOf['slices'])}>${map.miniMap(by['slices']).replace(/href="#/g, 'href="slices.html#')}</div>`,
  roots: () => roots.map(r => `<li><a href="seven-roots.html#${r.id}"><b>${r.t}</b></a><span>${r.d}</span></li>`).join(''),
  branches: () => parts.map(b => `<section class="hb br"${style(b)}><div><h3><a href="branch-${b.n}.html">${b.title}</a></h3><p>${b.blurb}</p><p class="prog" data-part="${b.lessons.join(' ')}">${b.lessons.length} lessons</p></div><div class="hlim">${b.limbs.map(([t, ids]) => `<div><h4>${t}</h4><ul>${ids.filter(id => by[id]).map(id => `<li data-id="${id}"><a href="${id}.html">${by[id].key}</a></li>`).join('')}</ul></div>`).join('')}</div></section>`).join(''),
}[k] ?? (() => { problems.push('home: ' + m); return ''; }))());

const shell = ({ body, id, t, desc, head = '', tail = '', cls = '' }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(t)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(desc)}">
${head}
</head>
<body${cls ? ` class="${cls}"` : ''}>
<a class="skip" href="#main">Skip to the content</a>
<header class="top"><button type="button" id="menu" aria-expanded="false" aria-controls="side">Lessons</button><a class="brand" href="index.html">${site.title}</a><span class="grow"></span><a class="tl" href="map.html">The map</a><a class="tl" href="review.html">Review</a><a class="tl" href="go-sheet.html">Go on one page</a><a class="tl" href="backend-sheet.html">Backend on one page</a><button type="button" id="find">Search <kbd>/</kbd></button><button type="button" id="theme">Light</button><span class="read" aria-hidden="true"></span></header>
<div class="frame"><nav id="side" aria-label="Course">${nav(id)}</nav><main id="main" tabindex="-1">${body}</main></div>
<footer class="foot"><p>The examples were run with ${verified.version} on Linux and PostgreSQL 16, and the output on the page is what they printed. Blocks marked "not run here" were not. The database examples in Go reached PostgreSQL through <a href="setup.html#how-the-examples-were-run">a small stand-in driver</a>. <a href="sources.html">Sources</a>. Lessons, drawings and code are original to this site.</p></footer>
<dialog id="search" aria-label="Search the course"><form method="dialog"><input id="q" type="search" placeholder="Search lessons, errors, words" aria-label="Search" autocomplete="off"><button>Close</button></form><ul id="hits"></ul></dialog>
${tail}
</body>
</html>`;
const early = `<script>try{document.documentElement.dataset.look=localStorage.getItem('gttr-look')||'dark'}catch(e){document.documentElement.dataset.look='dark'}</script>`;
const icon = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2310241d'/%3E%3Cg fill='none' stroke-width='2.6' stroke-linecap='round'%3E%3Cpath d='M16 27V15' stroke='%23f4efe2'/%3E%3Cpath d='M16 18C12 17 9 14 8 9' stroke='%23ffab6b'/%3E%3Cpath d='M16 18c4-1 7-4 8-9' stroke='%2379cdf2'/%3E%3Cpath d='M16 15V6' stroke='%239fdc7f'/%3E%3C/g%3E%3C/svg%3E">`;
const desc = 'Go and backend engineering from first principles, laid out as one mind map: ten branches, three limbs on each, four lessons on a limb. Every example was really run.';
const hasSim = h => h.includes('data-sim=');
const all = [
  { id: 'index', t: site.title, desc, body: home, cls: 'home' },
  ...pages.map(p => ({ id: p.id, t: `${plain(p.title)} | ${site.title}`, desc: plain(p.lead), body: lessonBody(p) })),
  { id: 'map', t: `The map | ${site.title}`, desc: 'The whole course on one mind map.', body: mapPage, cls: 'wide1' },
  ...parts.map((b, i) => ({ id: `branch-${b.n}`, t: `${b.title} | ${site.title}`, desc: b.blurb, body: branchPage(b, i) })),
  { id: 'review', t: `Review | ${site.title}`, desc: 'Spaced review of every twig and question in the course.', body: review },
  { id: 'glossary', t: `Glossary | ${site.title}`, desc: 'Every term of the course.', body: glossary },
  { id: 'decoder', t: `Error decoder | ${site.title}`, desc: 'Go error messages and the lessons that explain them.', body: errors },
  { id: 'sources', t: `Sources | ${site.title}`, desc: 'Every outside source this course relies on.', body: sources },
];
const ids = new Set(all.map(p => p.id)), idsOf = Object.fromEntries(all.map(p => [p.id, new Set([...p.body.matchAll(/ id="([^"]+)"/g)].map(m => m[1]))]));
for (const p of all) {
  const L = [...p.body.matchAll(/ id="([^"]+)"/g)].map(m => m[1]), dup = L.filter((x, i) => L.indexOf(x) !== i); if (dup.length) problems.push(`${p.id}: the id ${dup[0]} is used twice`);
  for (const [, a, b] of p.body.matchAll(/href="([\w-]+)\.html(?:#([\w-]+))?"/g)) { if (!ids.has(a)) (draft ? warnings : problems).push(`${p.id}: broken link to ${a}`); else if (b && !idsOf[a].has(b)) problems.push(`${p.id}: broken link to ${a}#${b}`); }
  for (const [, b] of p.body.matchAll(/href="#([\w-]+)"/g)) if (!idsOf[p.id].has(b)) problems.push(`${p.id}: broken anchor #${b}`);
}
const index = [...pages.map(p => [p.id, plain(p.title), p.toc.map(t => plain(t.key + ' ' + t.t)).join(' · '), plain(`${p.lead} ${p.why} ${p.html.replace(/<div class="out[\s\S]*?<\/pre><\/div>/g, ' ')}`).slice(0, 6000)])];
const data = `window.COURSE=${JSON.stringify({ index, twigs: lessons.flatMap(p => p.toc.map(t => ({ q: `${p.id}~${t.a}`, id: p.id, n: p.part.n, k: t.key, s: t.say, l: p.key, t: plain(p.title) }))), quiz: quizzes.map(q => ({ q: q.qid, id: q.id, n: partOf[q.id]?.n, t: title[q.id], h: q.html })) }).replace(/</g, '\\u003c')};`;

rmSync(dist, { recursive: true, force: true }); mkdirSync(join(dist, 'assets'), { recursive: true });
cpSync(join(root, 'assets/fonts'), join(dist, 'assets/fonts'), { recursive: true });
const css = ['base.css', 'scene.css', 'look.css'].map(f => read('assets/' + f)).join('\n');
writeFileSync(join(dist, 'assets/style.css'), css); writeFileSync(join(dist, 'assets/app.js'), appJs); writeFileSync(join(dist, 'assets/sims.js'), simsJs); writeFileSync(join(dist, 'assets/course-data.js'), data); writeFileSync(join(dist, '.nojekyll'), '');
// a version from the content, so a browser never shows an old style or script after an update
const v = createHash('sha256').update(css + appJs + simsJs + JSON.stringify(all.map(p => p.body))).digest('hex').slice(0, 8);
const head = `${early}\n${icon}\n<link rel="stylesheet" href="assets/style.css?v=${v}">`, tail = b => `${hasSim(b) ? `<script src="assets/sims.js?v=${v}" defer></script>\n` : ''}<script src="assets/app.js?v=${v}" defer></script>`;
for (const p of all) writeFileSync(join(dist, `${p.id}.html`), shell({ ...p, head, tail: tail(p.body) }));
writeFileSync(join(dist, '404.html'), shell({ id: '404', t: `Page not found | ${site.title}`, desc, body: '<article><header class="lh"><h1>Nothing grows here</h1></header><p>The address may have changed. Look on <a href="map.html">the map</a>, or go back to <a href="index.html">the start</a>.</p></article>', head, tail: tail('') }));

if (process.argv.includes('--single')) {
  const one = css.replace(/url\(fonts\/([^)]+)\)/g, (m, f) => `url(data:font/woff2;base64,${readFileSync(join(root, 'assets/fonts', f)).toString('base64')})`);
  const re = (h, id) => h.replace(/href="([\w-]+)\.html(?:#([\w-]+))?"/g, (m, a, b) => `href="#${a}${b ? '--' + b : ''}"`).replace(/href="#([\w-]+)"/g, (m, a) => ids.has(a.split('--')[0]) ? m : `href="#${id}--${a}"`);
  const search = `<meta name="claude:search" content="A course on the Go language and backend engineering from first principles, laid out as one mind map that is drawn as a tree with ten coloured branches, seven roots and a leaf for every lesson. For reading, typing small programs, redrawing each lesson from memory and spaced review. Line drawings of stick figures, step-by-step value views, small simulators, quizzes. Dark green page. Similar to an interactive textbook.">`;
  const safe = s => s.replace(/<\/script/g, '<\\/script');
  const html = shell({ id: '', t: site.title, desc, body: re(home, 'index'), cls: 'home', head: `${search}\n${early}\n${icon}\n<style>${one}</style>`,
    tail: `${all.map(p => `<template data-page="${p.id}" data-t="${esc(p.t)}" data-c="${p.cls ?? ''}">${re(p.body, p.id)}</template>`).join('\n')}<script>${data}</script><script>${safe(simsJs)}</script><script>${safe(appJs)}</script>` })
    .replace(/(<header class="top">[\s\S]*?<\/nav>)/, m => re(m, 'index')).replace(/<footer class="foot">[\s\S]*?<\/footer>/, m => re(m, 'index')).replace('href="#index--main"', 'href="#main"');
  const safeHtml = html.split(/(<script>[\s\S]*?<\/script>)/).map((x, i) => x.replace(/\ufffd/g, i % 2 ? '\\ufffd' : '&#xFFFD;')).join(''); // the preview service refuses a raw replacement sign
  mkdirSync(join(root, 'dist-single'), { recursive: true }); writeFileSync(join(root, 'dist-single/index.html'), safeHtml); console.log(`single file: ${(html.length / 1e6).toFixed(1)} MB`);
}
if (warnings.length) console.log('warnings:\n  ' + warnings.join('\n  '));
if (problems.length) { console.log('PROBLEMS:\n  ' + problems.join('\n  ')); process.exitCode = 1; }
console.log(`${all.length} pages, ${lessons.length} lessons, ${total} examples, ${quizzes.length} questions, ${lessons.reduce((a, p) => a + p.toc.length, 0)} twigs, ${sourceCount} sources`);
