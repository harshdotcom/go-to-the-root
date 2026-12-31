// Draws the map: the tree on the front page, the map page, the map of one branch and the small map of a lesson.
import { branches, crown, parts, roots, site } from './course.mjs';
import { textWidth } from './stage.mjs';
const n1 = n => Math.round(n * 10) / 10, P = (...a) => a.map(n1).join(' '), esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export const col = b => `--d:${b.c[0]};--l:${b.c[1]}`;
const leaf = (x, y, ang, id, t, k = 1) => `<a href="${id}.html" data-id="${id}" class="lf1" aria-label="${esc(t)}"><title>${esc(t)}</title><path d="M0 0C5 -9 16 -9 22 0C16 9 5 9 0 0Z" transform="translate(${P(x, y)}) rotate(${n1(ang)})${k !== 1 ? ` scale(${k})` : ''}"/></a>`;
const bez = (a, b, c, d, t) => { const u = 1 - t; return [0, 1].map(i => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]); };

// ---- front page: a real tree. Leaves are lessons, roots are the seven facts ----
export function treeWide(title) {
  const W = 1240, H = 860, cx = 620, gy = 590, o = [];
  const ang = [174, 157, 141, 125, 103, 77, 55, 39, 23, 6];
  // trunk
  const trunk = `M${cx - 26} ${gy + 6}C${cx - 14} ${gy - 60} ${cx - 16} ${gy - 100} ${cx - 10} ${gy - 170}H${cx + 10}C${cx + 16} ${gy - 100} ${cx + 14} ${gy - 60} ${cx + 26} ${gy + 6}Z`;
  const back = [], front = [];
  branches.forEach((b, i) => {
    const th = ang[i] * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), up = Math.abs(c) < .5;
    const from = [cx + c * 8, gy - 100 - s * 70], end = [cx + c * (up ? 430 : 404), gy - 128 - s * 336], m1 = [cx + c * 70, gy - 170 - s * 60], m2 = [cx + c * 250, gy - 150 - s * 250 - (up ? 0 : 20)];
    let tip; let g = `<path class="bough" d="M${P(...from)}C${P(...m1, ...m2, ...end)}"/>`, leaves = '';
    b.limbs.forEach(([, ids], j) => {
      const steep = i === 4 || i === 5, t0 = steep ? [.46, .7, .92][j] : [.56, .72, .9][j], a = bez(from, m1, m2, end, t0), a2 = bez(from, m1, m2, end, t0 - .03), g0 = Math.atan2(a[1] - a2[1], a[0] - a2[0]), side = j === 2 ? 0 : steep ? (c < 0 ? -1 : 1) : (j ? -1 : 1) * (c < 0 ? -1 : 1), dir = g0 + side * (steep ? .7 : .82), L = j === 2 ? 78 : steep ? 62 : 80, e = [a[0] + Math.cos(dir) * L, a[1] + Math.sin(dir) * L], q = [a[0] + Math.cos(dir - side * .3) * L * .5, a[1] + Math.sin(dir - side * .3) * L * .5];
      if (j === 2) tip = e;
      g += `<path class="limb" d="M${P(...a)}Q${P(...q, ...e)}"/>`;
      ids.forEach((id, k) => { const t = [.3, .55, .8, 1][k], p = [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * q[0] + t * t * e[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * q[1] + t * t * e[1]], r = dir * 180 / Math.PI + [-52, 52, -48, 0][k]; leaves += leaf(p[0], p[1], r, id, title[id] ?? id, 1); });
    });
    back.push(`<g class="br" style="${col(b)}">${g}${leaves}</g>`);
    // name of the branch, right after its last leaf
    const an = up ? 'middle' : c < 0 ? 'end' : 'start', lx = tip[0] + (up ? c * 30 : Math.sign(c) * 30), ly = tip[1] - (up ? 36 : -6);
    front.push([b, lx, ly, an]);
  });
  // keep the names inside the picture
  const names = front.map(([b, x, y, an]) => { const w = textWidth(b.title, 21); let X = x; if (an === 'end') X = Math.max(X, w + 14); if (an === 'start') X = Math.min(X, W - w - 14); return `<a href="branch-${b.n}.html" class="bn br" style="${col(b)}"><text x="${n1(X)}" y="${n1(y)}" text-anchor="${an}">${b.title}</text></a>`; });
  const top = crown.lessons.map((id, k) => leaf(cx + [-9, 9, -5, 5][k], gy - [330, 330, 352, 352][k], [-150, -30, -115, -65][k], id, title[id] ?? id)).join('');
  // roots
  const rx = [-520, -350, -178, 0, 178, 350, 520];
  const under = roots.map((r, i) => { const x = cx + rx[i], y = gy + 178 - Math.abs(rx[i]) * .1, w = r.t.split(' '), two = r.t.length > 17, cut = Math.ceil(w.length / 2), lines = two ? [w.slice(0, cut).join(' '), w.slice(cut).join(' ')] : [r.t]; return `<path class="root" d="M${P(cx + rx[i] * .035, gy)}C${P(cx + rx[i] * .1, gy + 70, x - rx[i] * .28, gy + 60, x, y - 24)}"/><path class="root thin" d="M${P(cx + rx[i] * .45, gy + 72)}q${P(rx[i] ? Math.sign(rx[i]) * 14 : 10, 34, rx[i] ? Math.sign(rx[i]) * 6 : -8, 62)}"/><a href="seven-roots.html#${r.id}" class="rn"><text x="${n1(x)}" y="${n1(y)}" text-anchor="middle">${lines.map((l, k) => `<tspan x="${n1(x)}" dy="${k ? 21 : 0}">${l}</tspan>`).join('')}</text></a>`; }).join('');
  return `<svg class="tree wide" viewBox="0 0 ${W} ${H}" role="group" aria-label="The whole course as a tree. Seven roots are the basic facts, ten branches are the subjects, and each leaf is a lesson."><rect class="soil" x="-2000" y="${gy}" width="5240" height="${H}"/>${back.join('')}<path class="trunk" d="${trunk}"/><path class="limb crown" d="M${cx} ${gy - 160}V${gy - 338}"/><g class="br" style="${col(crown)}">${top}</g>${names.join('')}<a href="branch-11.html" class="bn br" style="${col(crown)}"><text x="${cx}" y="${gy - 418}" text-anchor="middle">The whole<tspan x="${cx}" dy="22">tree</tspan></text></a>${under}</svg>`;
}
export function treeTall(title) {
  const W = 390, cx = 195, step = 104, top = 96, gy = top + step * 5 + 26, H = gy + 330, o = [];
  branches.forEach((b, i) => { const left = i < 5, row = 4 - (i % 5), s = left ? -1 : 1, y = top + row * step + 34, x1 = cx + s * 176, lv = b.lessons.map((id, k) => { const t = (k + .7) / 12, x = cx + s * (26 + t * 146), yy = y + 26 * (1 - t) ** 2; return leaf(x, yy, (s < 0 ? 180 : 0) + (k % 2 ? 58 : -58), id, title[id] ?? id, .8); }).join('');
    o.push(`<g class="br" style="${col(b)}"><path class="limb" d="M${cx} ${y + 40}Q${P(cx + s * 40, y + 4, x1, y)}"/>${lv}<a href="branch-${b.n}.html" class="bn"><text x="${n1(cx + s * 183)}" y="${y - 26}" text-anchor="${left ? 'start' : 'end'}">${b.title}</text></a></g>`); });
  const r = roots.map((r, i) => { const y = gy + 52 + i * 38, s = i % 2 ? 1 : -1; return `<path class="root" d="M${cx} ${gy}C${P(cx + s * 4, y - 30, cx + s * 8, y - 8, cx + s * 26, y - 5)}"/><a href="seven-roots.html#${r.id}" class="rn"><text x="${cx + s * 32}" y="${y}" text-anchor="${s < 0 ? 'end' : 'start'}">${r.t.replace('You do not know who is asking', 'Who is asking?')}</text></a>`; }).join('');
  return `<svg class="tree tall" viewBox="0 0 ${W} ${H}" role="group" aria-label="The whole course as a tree. Seven roots are the basic facts, ten branches are the subjects, and each leaf is a lesson."><rect class="soil" x="-500" y="${gy}" width="1400" height="${H}"/><path class="trunk" d="M${cx - 15} ${gy + 4}C${cx - 6} ${gy - 90} ${cx - 5} ${top + 80} ${cx - 2} ${top}H${cx + 2}C${cx + 5} ${top + 80} ${cx + 6} ${gy - 90} ${cx + 15} ${gy + 4}Z"/>${o.join('')}<g class="br" style="${col(crown)}">${crown.lessons.map((id, k) => leaf(cx, top + 6 - (k > 1 ? 14 : 0), [-150, -30, -120, -60][k], id, title[id] ?? id, .85)).join('')}<a href="branch-11.html" class="bn"><text x="${cx}" y="${top - 42}" text-anchor="middle">${crown.title}</text></a></g>${r}</svg>`;
}

// ---- the map as nested lists: readable without a script, and the lines are drawn by the style sheet ----
const twigs = p => `<ul class="tw">${p.toc.map(t => `<li><span class="tk">${t.key}</span> <span class="ts">${t.say}</span></li>`).join('')}</ul>`;
const lessonNode = (p, pic) => `<li class="ln1" data-id="${p.id}" data-roots="${p.rootIds.join(' ')}"><div class="nd">${pic ? `<span class="pic">${p.hookSvg}</span>` : ''}<a href="${p.id}.html"><b>${p.key}</b><span>${p.title}</span></a></div>${twigs(p)}</li>`;
const limbs = (b, by, pic) => `<ul class="li1">${b.limbs.map(([t, ids]) => `<li><div class="nd lim">${t}</div><ul class="le">${ids.map(id => by[id]).filter(Boolean).map(p => lessonNode(p, pic)).join('')}</ul></li>`).join('')}</ul>`;
const branchNode = (b, by) => `<li class="bra br" style="${col(b)}"><details open><summary class="nd"><span>${b.title}</span></summary>${limbs(b, by)}</details><a class="go1" href="branch-${b.n}.html" aria-label="Open the branch ${esc(b.title)}">Open</a></li>`;
export const fullMap = by => `<div class="mm" data-level="2"><div class="side lang"><h2>Go</h2><ul class="bs">${branches.slice(0, 5).map(b => branchNode(b, by)).join('')}</ul></div><div class="mid"><div class="heart">${site.title}</div></div><div class="side be"><h2>Backend</h2><ul class="bs">${[...branches.slice(5), crown].map(b => branchNode(b, by)).join('')}</ul></div></div>`;
export const branchMap = (b, by) => `<div class="mm one br" style="${col(b)}" data-level="3"><div class="side be"><ul class="bs"><li class="bra"><div class="nd big1">${b.key}</div>${limbs(b, by)}</li></ul></div></div>`;

// ---- the small map of one lesson: the picture in the middle, its twigs around it ----
export function miniMap(p, { cover = false } = {}) {
  const T = p.toc, h = Math.ceil(T.length / 2), right = T.slice(0, h), left = T.slice(h);
  const wires = (n, flip) => `<svg class="wire" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: n }, (_, i) => { const y = (i + .5) / n * 100; return `<path d="${flip ? `M100 50C50 50 60 ${n1(y)} 0 ${n1(y)}` : `M0 50C50 50 40 ${n1(y)} 100 ${n1(y)}`}"/>`; }).join('')}</svg>`;
  const tw = t => `<li data-k="${t.a}"><a href="#${t.a}">${t.key}</a><span>${t.say}</span></li>`;
  return `<div class="mini"><ul class="mt l">${left.map(tw).join('')}</ul>${wires(left.length, true)}<figure class="mc panel">${p.hookSvg}<figcaption>${p.key}</figcaption></figure>${wires(right.length, false)}<ul class="mt r">${right.map(tw).join('')}</ul></div>`;
}
