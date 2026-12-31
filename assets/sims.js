// The small machines inside some lessons. Each one gets an empty box and fills it.
window.SIMS = (() => {
  const el = (t, a = {}, ...k) => { const n = document.createElement(t); for (const i in a) i.startsWith('on') ? n[i] = a[i] : i === 'text' ? n.textContent = a[i] : n.setAttribute(i, a[i]); n.append(...k); return n; };
  const slider = (ui, label, min, max, value, step, show, on) => { const b = el('b'), i = el('input', { type: 'range', min, max, step, value }), l = el('label', {}, label + ' ', b); l.append(i); ui.append(l); const f = () => { b.textContent = show(+i.value); on(); }; i.oninput = f; b.textContent = show(value); return () => +i.value; };
  const say = ui => { const p = el('p', { class: 'say', 'aria-live': 'polite' }); ui.append(p); return h => { p.innerHTML = h; }; };
  const button = (row, t, f) => { const b = el('button', { type: 'button', text: t, onclick: f }); row.append(b); return b; };
  const num = (x, d = 0) => x.toLocaleString('en-GB', { maximumFractionDigits: d });
  const bars = (ui, rows) => { const g = el('div', { class: 'bars' }); ui.append(g); return r => { const m = Math.max(...r.map(x => x[1]), 1e-9); g.innerHTML = r.map(([t, v, s]) => `<span>${t}</span><i style="width:${Math.max(0, v / m * 100)}%"></i><span>${s ?? num(v)}</span>`).join(''); }; };
  const svg = (ui, w, h, label) => { const d = el('div'); ui.append(d); return b => { d.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${b}</svg>`; }; };
  return {
  slice(ui) {
    const wall = [10, 20, 30, 40, 50, 60, 70, 80], r = el('div', { class: 'cellr' }); ui.append(r); let ready = false;
    const draw = () => { if (!ready) return; let a = A(), b = B(); if (b < a) b = a; r.innerHTML = wall.map((v, i) => `<span class="${i >= a && i < b ? 'on' : i >= b ? 'cap' : ''}">${v}</span>`).join(''); out(`<b>wall[${a}:${b}]</b> has length <b>${b - a}</b> and capacity <b>${wall.length - a}</b>. ${b === a ? 'It shows nothing, but it still has a place.' : `Its pointer leads to the element ${wall[a]}.`} Bricks with a ring are outside the window and still inside the capacity.`); };
    const A = slider(ui, 'Start', 0, 8, 1, 1, String, draw), B = slider(ui, 'End', 0, 8, 4, 1, String, draw), out = say(ui); ready = true; draw();
  },
  channel(ui) {
    const cap = 3; let q = [], n = 1, ws = 0, wr = 0; const r = el('div', { class: 'cellr' }), row = el('div', { class: 'row' }); ui.append(r, row);
    const draw = m => { r.innerHTML = Array.from({ length: cap }, (_, i) => `<span class="${i < q.length ? 'on' : ''}">${q[i] ?? ''}</span>`).join(''); out(m); send.disabled = !!ws; recv.disabled = !!wr; };
    const send = button(row, 'shelf <- value', () => { if (wr) { wr = 0; const v = n++; return draw(`The waiting receiver gets <b>${v}</b> at once. Both go on.`); } if (q.length === cap) { ws = 1; return draw(`The shelf is full. The sender of <b>${n}</b> <b>waits</b> until somebody takes a value.`); } q.push(n++); draw(`Put down <b>${q.at(-1)}</b>. The sender goes on. len is ${q.length}, cap is ${cap}.`); });
    const recv = button(row, '<-shelf', () => { if (!q.length) { wr = 1; return draw('The shelf is empty. The receiver <b>waits</b> until a value comes.'); } const v = q.shift(); let m = `Took <b>${v}</b>, the oldest one.`; if (ws) { ws = 0; q.push(n++); m += ` Now there is room, so the waiting sender puts down <b>${q.at(-1)}</b> and goes on.`; } draw(m); });
    const out = say(ui); draw('An empty shelf with room for 3. Send a few times, then receive.');
  },
  btree(ui) {
    let ready = false; const draw = () => { if (!ready) return; const rows = 10 ** N(), f = F(); let pages = Math.ceil(rows / f), h = 1; while (pages > 1) { pages = Math.ceil(pages / f); h++; } b([['Read every row', Math.log10(rows) + .3, `${num(rows)} rows`], ['Walk the tree', Math.log10(h) + .3, `${h} page${h > 1 ? 's' : ''}`]]); out(`Each step chooses one of <b>${num(f)}</b> ways, so ${num(f)} multiplied by itself ${h} time${h > 1 ? 's' : ''} covers ${num(rows)} rows. Ten times more rows costs at most one more step. (The bars grow by powers of ten.)`); };
    const N = slider(ui, 'Rows in the table', 2, 10, 6, 1, v => num(10 ** v), draw), F = slider(ui, 'Entries on one page of the index', 50, 500, 300, 50, num, draw), b = bars(ui), out = say(ui); ready = true; draw();
  },
  latency(ui) {
    const rows = [['Read from memory', 100], ['Read from an SSD', 100e3], ['Round trip in one building', 500e3], ['Round trip Mumbai to London', 130e6]], unit = s => s < 1 ? `${num(s * 1e3)} ms` : s < 90 ? `${num(s, 1)} s` : s < 5400 ? `${num(s / 60, 0)} minutes` : s < 172800 ? `${num(s / 3600, 1)} hours` : `${num(s / 86400, 0)} days`, real = n => n < 1e3 ? `${n} ns` : n < 1e6 ? `${num(n / 1e3)} \u00b5s` : `${num(n / 1e6, 1)} ms`;
    let ready = false; const draw = () => { if (!ready) return; const k = 10 ** K(); b(rows.map(([t, n]) => [t, Math.log10(n), `${real(n)}, feels like ${unit(n * k / 1e9)}`])); out(`Stretched ${num(k)} times. Typical orders of size, not promises: your own machine will differ. The bars grow by powers of ten, because otherwise only the last one could be seen.`); };
    const K = slider(ui, 'Stretch time by', 0, 7, 7, 1, v => num(10 ** v), draw), b = bars(ui), out = say(ui); ready = true; draw();
  },
  littles(ui) {
    let ready = false; const draw = () => { if (!ready) return; const r = R(), w = W() / 1e3, l = r * w, p = Pn(); b([['Busy on average', l, num(l, 1)], ['Connections you have', p, num(p)]]); out(l < p * .8 ? `${num(r)} x ${num(w, 3)} s = <b>${num(l, 1)}</b> connections in use on average. There is room to spare.` : l < p ? `<b>${num(l, 1)}</b> of ${p} are busy on average. It fits, but every small rush has to wait.` : `You need <b>${num(l, 1)}</b> on average and have ${p}. The queue <b>grows without end</b>: more connections, fewer requests, or shorter work.`); };
    const R = slider(ui, 'Requests each second', 10, 1000, 200, 10, num, draw), W = slider(ui, 'Each holds a connection for', 5, 500, 40, 5, v => v + ' ms', draw), Pn = slider(ui, 'Connections in the pool', 1, 100, 20, 1, num, draw), b = bars(ui), out = say(ui); ready = true; draw();
  },
  balancer(ui) {
    let mode = 0, seed = 7; const names = ['Round robin', 'Fewest in progress', 'Two random choices'], row = el('div', { class: 'row' }); ui.append(row); const bt = names.map((t, i) => button(row, t, () => { mode = i; run(); }));
    const run = () => { let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, load = [0, 0, 0, 0], most = [0, 0, 0, 0], speed = [1, 1, 1, .4]; let rr = 0;
      for (let t = 0; t < 400; t++) { const i = mode === 0 ? rr++ % 4 : mode === 1 ? load.indexOf(Math.min(...load)) : (() => { const a = Math.floor(rnd() * 4), c = (a + 1 + Math.floor(rnd() * 3)) % 4; return load[a] <= load[c] ? a : c; })(); load[i] += rnd() < .1 ? 8 : 1; for (let k = 0; k < 4; k++) { load[k] = Math.max(0, load[k] - speed[k] * .56); most[k] = Math.max(most[k], load[k]); } }
      bt.forEach((x, i) => x.setAttribute('aria-pressed', i === mode)); b(most.map((v, i) => [`Server ${i + 1}${i === 3 ? ' (slow)' : ''}`, v, num(v)])); out(`<b>${names[mode]}</b>. The bars show the most work that was ever waiting at each server, for the same 400 requests, one in ten of them heavy. ${mode ? 'Looking before sending keeps the slow server from drowning.' : 'Taking turns is blind: the slow server gets as much as the others.'}`); };
    const b = bars(ui), out = say(ui); const r2 = el('div', { class: 'row' }); ui.append(r2); button(r2, 'Other requests', () => { seed = seed * 31 % 10007 + 1; run(); }); run();
  },
  cache(ui) {
    let ready = false; const draw = () => { if (!ready) return; const h = H() / 100, c = 1, d = D(), avg = h * c + (1 - h) * (c + d); b([['Without a cache', d, `${num(d)} ms`], ['With the cache', avg, `${num(avg, 1)} ms`]]); out(`On average <b>${num(avg, 1)} ms</b>, and the database sees <b>${num((1 - h) * 1000)}</b> of 1,000 questions. ${h >= .9 ? 'From 90% to 95% looks small, yet it halves the misses.' : h < .3 ? 'With so few hits, the cache is mostly one more thing that can be wrong.' : ''}`); };
    const H = slider(ui, 'Found in the cache', 0, 99, 80, 1, v => v + '%', draw), D = slider(ui, 'The database needs', 2, 200, 50, 2, v => v + ' ms', draw), b = bars(ui), out = say(ui); ready = true; draw();
  },
  ring(ui) {
    const hash = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; }, keys = Array.from({ length: 1000 }, (_, i) => 'key-' + i), C = ['#ffd15c', '#79cdf2', '#ff9490', '#9fdc7f', '#c9a8ff', '#ffab6b', '#6fdcc4', '#f59ad0'];
    let n = 4; const V = 40, pts = m => Array.from({ length: m }, (_, s) => Array.from({ length: V }, (_, v) => [hash(`server-${s}#${v}`), s])).flat().sort((a, b) => a[0] - b[0]), own = (p, k) => { const h = hash(k); return (p.find(x => x[0] >= h) ?? p[0])[1]; };
    const draw0 = svg(ui, 340, 230, 'A ring cut into arcs, one colour for each machine'), row = el('div', { class: 'row' }), out = say(ui); ui.insertBefore(row, ui.lastChild);
    const draw = from => { const p = pts(n), a = p.map((x, i) => { const s = i ? p[i - 1][0] : p.at(-1)[0] - 1, q = t => [170 + Math.sin(t * 2 * Math.PI) * 92, 115 - Math.cos(t * 2 * Math.PI) * 92].map(v => v.toFixed(1)).join(' '); return `<path d="M${q(s)}A92 92 0 ${x[0] - s > .5 ? 1 : 0} 1 ${q(x[0])}" fill="none" stroke="${C[x[1]]}" stroke-width="24"/>`; }).join(''); draw0(a + `<text x="170" y="112" text-anchor="middle" style="font-size:30px;font-weight:700">${n}</text><text class="so" x="170" y="134" text-anchor="middle">machines</text>`);
      if (from) { const o = pts(from), moved = keys.filter(k => own(o, k) !== own(p, k)).length, mod = keys.filter(k => Math.floor(hash(k) * 4294967296) % from !== Math.floor(hash(k) * 4294967296) % n).length; out(`From ${from} to ${n} machines, <b>${moved}</b> of 1,000 keys move on the ring. With hash modulo n it would be <b>${mod}</b>.`); } else out('Each colour is a machine. A key belongs to the next point clockwise. Each machine has 40 points, so that the shares come out similar.'); less.disabled = n < 2; more.disabled = n > 7; };
    const more = button(row, 'Add a machine', () => { n++; draw(n - 1); }), less = button(row, 'Take one away', () => { n--; draw(n + 1); }); draw();
  },
  bucket(ui) {
    const size = 5; let t = size, clock = 0, ok = 0, no = 0; const r = el('div', { class: 'cellr' }), row = el('div', { class: 'row' }); ui.append(r, row);
    const draw = m => { r.innerHTML = Array.from({ length: size }, (_, i) => `<span class="${i < Math.floor(t) ? 'on' : ''}"></span>`).join(''); out(m + ` <span>Second ${clock}. Passed ${ok}, refused ${no}.</span>`); };
    const one = () => { if (t >= 1) { t--; ok++; return true; } no++; return false; };
    button(row, 'Send one request', () => draw(one() ? 'One token spent: <b>200 OK</b>.' : 'No token left: <b>429</b>, Retry-After: 1.')); button(row, 'Send eight at once', () => { let a = 0; for (let i = 0; i < 8; i++) a += one(); draw(`<b>${a}</b> passed, <b>${8 - a}</b> got 429.`); }); button(row, 'Wait one second', () => { clock++; t = Math.min(size, t + 1); draw(t === size ? 'The bucket is full. More waiting adds nothing.' : 'One token drops in.'); });
    const out = say(ui); draw('A bucket for 5 tokens, and one new token each second.');
  },
  backoff(ui) {
    let mode = 0, seed = 3; const names = ['Same pause', 'Doubling pause', 'Doubling, with full jitter'], row = el('div', { class: 'row' }); ui.append(row); const bt = names.map((t, i) => button(row, t, () => { mode = i; run(); }));
    const draw = svg(ui, 640, 210, 'How many of 100 clients come back in each moment'), out = say(ui), r2 = el('div', { class: 'row' }); ui.append(r2); button(r2, 'Again', () => { seed += 17; run(); });
    const run = () => { let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, bin = Array(80).fill(0); for (let c = 0; c < 100; c++) { let t = 0; for (let k = 0; k < 5; k++) { const cap = Math.min(16, 2 ** k); t += mode === 0 ? 2 : mode === 1 ? cap : rnd() * cap; const i = Math.floor(t / 32 * 80); if (i < 80) bin[i]++; } } const m = 100;
      bt.forEach((x, i) => x.setAttribute('aria-pressed', i === mode)); const mx = Math.max(...bin); draw(bin.map((v, i) => v ? `<rect x="${40 + i * 7.3}" y="${(170 - v / m * 140).toFixed(1)}" width="6" height="${(v / m * 140).toFixed(1)}" fill="var(--br,var(--acc))"/>` : '').join('') + `<path d="M40 171H626" stroke="var(--edge)"/><text class="so" x="34" y="36" text-anchor="end">100</text><text class="so" x="34" y="175" text-anchor="end">0</text>${[0, 8, 16, 24, 32].map(x => `<text class="so" x="${40 + x / 32 * 584}" y="194" text-anchor="${x === 32 ? 'end' : 'middle'}">${x} s</text>`).join('')}`);
      out(`<b>${names[mode]}</b>: 100 clients failed at the same moment. At worst <b>${mx}</b> of them come back together.${mode === 2 ? ' Chance spreads them out.' : ' They stay in step and hit the server as one wall.'}`); }; run();
  },
  };
})();
