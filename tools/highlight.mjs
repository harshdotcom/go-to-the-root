// A small syntax highlighter for the languages the course uses.
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const span = (c, s) => `<span class="${c}">${esc(s)}</span>`;
const lines = (src, f) => src.split('\n').map(f).join('\n');
const KW = new Set('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var'.split(' '));
const TY = new Set('any bool byte comparable complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr'.split(' '));
const BI = new Set('append cap clear close complex copy delete imag len make max min new panic print println real recover'.split(' '));
const CO = new Set('true false nil iota'.split(' '));
const GO = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|`[^`]*`|'(?:\\.|[^'\\\n])+')|(\b0[xbo][\da-fA-F_]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b)|([A-Za-z_]\w*)(?=(\s*\(|\[[\w\], ]+\]\()?)|([\s\S])/g;
const multi = (c, s) => s.split('\n').map(l => span(c, l)).join('\n');
export const go = src => src.replace(GO, (m, com, str, num, id, call, other) => com ? multi('c', com) : str ? multi('s', str) : num ? span('n', num) : id ? KW.has(id) ? span('k', id) : CO.has(id) ? span('n', id) : TY.has(id) ? span('t', id) : call || BI.has(id) && call ? span('f', id) : esc(id) : esc(other));
const SQLKW = new Set('add all alter analyze and as asc begin between by cascade case check collate column commit concurrently conflict constraint create cross database default delete desc distinct do drop else end excluded exists explain foreign for from full group having if in index inner insert into is isolation join key left level like limit locked not nothing null offset on only or order over partition primary read references repeatable returning rollback row select serializable set share skip table then transaction truncate type union unique update using values vacuum view when where with work'.split(' '));
const SQLTY = new Set('bigint bigserial boolean bytea char date double identity generated always int integer interval json jsonb numeric precision real serial smallint text time timestamp timestamptz uuid varchar'.split(' '));
const sql = src => src.replace(/(--[^\n]*)|('(?:''|[^'])*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|([\s\S])/g, (m, c, s, n, id, o) => c ? span('c', c) : s ? multi('s', s) : n ? span('n', n) : id ? SQLKW.has(id.toLowerCase()) ? span('k', id) : SQLTY.has(id.toLowerCase()) ? span('t', id) : esc(id) : esc(o));
const text = src => lines(src, l => /^(panic:|fatal error:|WARNING: DATA RACE|ERROR:|--- FAIL|FAIL)/.test(l) ? span('er', l) : /^(goroutine \d+|exit status|\t.*\.go:\d+)/.test(l) ? span('c', l) : (() => { const m = /^(\.?\/?[\w./-]+\.go:\d+(?::\d+)?:)(.*)$/.exec(l); return m ? span('c', m[1]) + esc(m[2]) : esc(l); })());
const json = src => src.replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(\d+(?:\.\d+)?|true|false|null)\b|([\s\S])/g, (m, s, c, n, o) => s ? span(c ? 't' : 's', s) + (c ? esc(c) : '') : n ? span('n', n) : esc(o));
const sh = src => lines(src, l => l.startsWith('$ ') ? span('p', '$ ') + `<b>${esc(l.slice(2))}</b>` : l.startsWith('#') ? span('c', l) : esc(l));
const http = src => { let head = true; return lines(src, (l, i) => { if (!l.trim()) head = false; if (!head) return esc(l); if (/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) |^HTTP\//.test(l)) return `<b>${esc(l)}</b>`; const m = /^([\w-]+:)(.*)$/.exec(l); return m ? span('t', m[1]) + esc(m[2]) : esc(l); }); };
const yaml = src => lines(src, l => /^\s*#/.test(l) ? span('c', l) : l.replace(/^(\s*(?:- )?)([\w./-]+)(:)(.*)$|([\s\S]+)/, (m, a, b, c, d, r) => r !== undefined ? esc(r) : a + span('t', b) + c + span('s', d)));
const docker = src => lines(src, l => /^\s*#/.test(l) ? span('c', l) : l.replace(/^([A-Z]+)( .*)?$|([\s\S]+)/, (m, a, b, r) => r !== undefined ? esc(r) : span('k', a) + esc(b ?? '')));
const mod = src => lines(src, l => l.replace(/^(\s*)(module|go|require|replace|toolchain|tool)\b|([\s\S])/g, (m, a, b, r) => r !== undefined ? esc(r) : a + span('k', b)));
const sessions = src => lines(src, l => { const m = /^([AB])> (.*)$/.exec(l); return m ? `<b class="ses-${m[1]}">${m[1]}</b> ${sql(m[2])}` : /^(ERROR|DETAIL|HINT)/.test(l.trim()) ? span('er', l) : span('c', l); });
const L = { go, sql, sh, text, json, http, yaml, docker, mod, sessions };
export function highlight(src, lang, marks = new Set()) {
  return (L[lang] ?? esc)(src).split('\n').map((l, i) => `<span class="ln${marks.has(i + 1) ? ' hl' : ''}">${l}\n</span>`).join('');
}
