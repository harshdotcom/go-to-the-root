// The whole mind map: ten branches, three limbs on each, four lessons on each limb, and a crown.
// Every lesson may only use ideas from lessons before it.
import { existsSync } from 'node:fs';
export const site = { title: 'Go to the Root', sub: 'Go and backend engineering from first principles, on one mind map', prefix: 'gttr' };
export const branches = [
  { n: 1, id: 'speak', side: 'go', title: 'Speak Go', key: 'Speak', c: ['#ffd15c', '#7a5600'], blurb: 'Your first programs: values, decisions, loops and functions, and how to read what the compiler tells you.',
    limbs: [['Run a program', ['first-program', 'go-tool', 'variables', 'constants']], ['Decide and count', ['numbers', 'strings', 'if-switch', 'for-loops']], ['Name an action', ['functions', 'closures', 'defer', 'project-guess']]] },
  { n: 2, id: 'memory', side: 'go', title: 'Data in memory', key: 'Memory', c: ['#ffab6b', '#94480a'], blurb: 'Where your values live and what a copy really copies. Slices and maps stop being magic.',
    limbs: [['One value', ['pointers', 'structs', 'value-or-pointer', 'zero-values']], ['Many values', ['arrays', 'slices', 'append', 'maps']], ['Where it lives', ['slice-traps', 'stack-heap', 'garbage-collector', 'project-inventory']]] },
  { n: 3, id: 'shape', side: 'go', title: 'Shape a program', key: 'Shape', c: ['#ff9490', '#a93230'], blurb: 'Methods, interfaces, packages and errors: how small parts fit together so that other people can read and change them.',
    limbs: [['Give data behaviour', ['methods', 'interfaces', 'small-interfaces', 'embedding']], ['Use it again', ['packages', 'modules', 'generics', 'iterators']], ['Say what went wrong', ['errors', 'wrapping-errors', 'panic', 'project-library']]] },
  { n: 4, id: 'together', side: 'go', title: 'Many at once', key: 'Together', c: ['#f59ad0', '#9c2c72'], blurb: 'Goroutines, locks, channels and context: many things in progress, without stepping on each other.',
    limbs: [['Start and wait', ['why-concurrency', 'goroutines', 'waiting', 'data-races']], ['Lock or send', ['mutex', 'channels', 'select', 'worker-pools']], ['Stay in control', ['context', 'goroutine-leaks', 'scheduler', 'project-crawler']]] },
  { n: 5, id: 'craft', side: 'go', title: 'Craft', key: 'Craft', c: ['#c9a8ff', '#6a3fb5'], blurb: 'Prove that it works, read and write data, measure before you tune, and leave code that others like to open.',
    limbs: [['Prove it', ['testing', 'fakes', 'fuzzing', 'benchmarks']], ['Read and write', ['streams', 'json', 'time', 'logging']], ['Keep it healthy', ['profiling', 'project-layout', 'style', 'project-logtool']]] },
  { n: 6, id: 'travel', side: 'backend', title: 'A request travels', key: 'Travel', c: ['#9db4ff', '#3450b8'], blurb: 'From a name in the address bar to a handler in your program, and back. You build each step by hand once.',
    limbs: [['Reach the machine', ['what-is-a-backend', 'addresses', 'dns', 'tcp']], ['Speak HTTP', ['http-by-hand', 'http-server', 'routing', 'requests-responses']], ['Travel safely', ['tls', 'http-client', 'http-versions', 'project-shortener']]] },
  { n: 7, id: 'contract', side: 'backend', title: 'The contract', key: 'Contract', c: ['#79cdf2', '#0f658c'], blurb: 'An API is a promise to people you will never meet. Make it clear, check what comes in, and keep it when things change.',
    limbs: [['Say what you offer', ['resources', 'safe-methods', 'status-codes', 'error-answers']], ['Take input with care', ['validation', 'pagination', 'idempotency', 'versioning']], ['Build it in layers', ['middleware', 'layers', 'beyond-rest', 'project-orders-api']]] },
  { n: 8, id: 'state', side: 'backend', title: 'State that stays', key: 'State', c: ['#6fdcc4', '#0b6b58'], blurb: 'Programs stop, disks stay. Why databases exist, how they find a row fast, and how they stay right when two people write.',
    limbs: [['Why a database', ['why-databases', 'write-ahead-log', 'tables-keys', 'go-and-sql']], ['Ask well', ['sql-queries', 'indexes', 'query-plans', 'n-plus-one']], ['Stay correct', ['transactions', 'isolation', 'migrations', 'project-bookings']]] },
  { n: 9, id: 'grow', side: 'backend', title: 'Grow', key: 'Grow', c: ['#9fdc7f', '#376c17'], blurb: 'More people, more data, more machines. Measure first, then do less work, do it later, or spread it out.',
    limbs: [['Measure first', ['latency', 'littles-law', 'stateless', 'load-balancing']], ['Do less, or later', ['caching', 'stale-caches', 'queues', 'at-least-once']], ['Spread the data', ['replication', 'consistency', 'sharding', 'other-stores']]] },
  { n: 10, id: 'alive', side: 'backend', title: 'Keep it alive', key: 'Alive', c: ['#dbdd6e', '#5f6106'], blurb: 'Parts fail, strangers knock, and you release on a Tuesday. Expect all three.',
    limbs: [['Expect failure', ['timeouts', 'retries', 'circuit-breakers', 'rate-limits']], ['Trust nobody', ['passwords', 'sessions-tokens', 'permissions', 'injection']], ['Run it', ['graceful-shutdown', 'metrics-traces', 'containers', 'releases']]] },
];
for (const b of branches) b.lessons = b.limbs.flatMap(l => l[1]);
export const crown = { n: 11, id: 'whole', side: 'crown', title: 'The whole tree', key: 'Whole', c: ['#f4efe2', '#4a4438'], blurb: 'Walk through the map once with a single request, build one system from all of it, and choose what to learn next.', limbs: [['Put it together', ['one-request', 'monolith-or-services', 'capstone', 'next-steps']]] };
crown.lessons = crown.limbs[0][1];
export const parts = [...branches, crown];
export const start = ['why', 'how-to-learn', 'seven-roots', 'setup'];
// The seven facts that everything on the map answers to.
export const roots = [
  { id: 'bytes', t: 'It is all bytes', d: 'A computer stores and moves bytes. Where they are and how many you copy decides most of the speed.' },
  { id: 'change', t: 'Code changes', d: 'Someone will read and change it, often while it runs. Plain code and clear borders make that safe.' },
  { id: 'distance', t: 'Distance takes time', d: 'A signal needs time to travel. Memory is near, a disk is far, another machine is very far.' },
  { id: 'many', t: 'Many at once', d: 'Many people ask at the same moment, and they touch the same things.' },
  { id: 'failure', t: 'Parts fail', d: 'Programs crash, cables break, answers get lost. The rest has to go on.' },
  { id: 'truth', t: 'Memory forgets', d: 'A program that stops loses everything it knew. What must last has to be written down, and one place has to be right.' },
  { id: 'trust', t: 'You do not know who is asking', d: 'Input comes from strangers. Check who it is, what they may do, and what they sent.' },
];
export const refs = [['map', 'The map'], ['review', 'Review'], ['go-sheet', 'Go on one page'], ['backend-sheet', 'Backend on one page'], ['decoder', 'Error decoder'], ['glossary', 'Glossary'], ['sources', 'Sources']];
const at = p => new URL('../content/' + p, import.meta.url).pathname;
export const dirOf = p => `${p.n}-${p.id}`;
export function lessonFiles() {
  const out = [];
  for (const id of start) { const path = at(`0-start/${id}.md`); if (existsSync(path)) out.push({ id, path, kind: 'start' }); }
  for (const p of parts) p.limbs.forEach(([limb, ids]) => ids.forEach(id => { const path = at(`${dirOf(p)}/${id}.md`); if (existsSync(path)) out.push({ id, path, kind: 'lesson', part: p, limb, n: p.lessons.indexOf(id) + 1 }); }));
  for (const id of ['go-sheet', 'backend-sheet']) { const path = at(`reference/${id}.md`); if (existsSync(path)) out.push({ id, path, kind: 'ref' }); }
  return out;
}
