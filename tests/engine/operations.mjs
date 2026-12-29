// node --conditions=browser --conditions=development tests/engine/operations.mjs [--native]
// The same corpus goes through standalone JS, the pinned compiled RX, and
// (with --native and BLOOD_BIN/BLOOD_SRC set) the native emitter.
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {operations} from '../../frontend/reader/operations.ts';
import {readPlan} from '../../frontend/reader/read.ts';
import {trace} from './solid.mjs';

const corpus = [
  {name: 'missing', s: 'x', t: '', n: 0, end: 0, list: [undefined], want: undefined, maybe: undefined, maybeList: undefined},
  {name: 'empty', s: '', t: '', n: 0, end: -1, list: [], want: 0, maybe: '', maybeList: []},
  {name: 'negative', s: 'abcabc', t: 'bc', n: -3, end: -1, list: [-1, -2], want: -1},
  {name: 'fractional', s: 'abcba', t: 'b', n: 1.5, end: 3.9, list: [2.5, -1.25], want: 2.5, maybe: ' abc ', maybeList: [2.5]},
  {name: 'NaN', s: 'aba', t: 'a', n: NaN, end: 3, list: [NaN, 1, undefined, NaN], want: NaN},
  {name: 'positive infinity', s: 'aba', t: 'a', n: Infinity, end: 3, list: [Infinity, 3, Infinity], want: Infinity},
  {name: 'negative infinity', s: 'aba', t: 'a', n: -Infinity, end: Infinity, list: [-Infinity, -1, 0], want: -Infinity},
  {name: 'emoji', s: '🦊a🦊', t: '🦊', n: 1, end: 3, list: [3, 2, 1], want: 3, maybe: ' 🦊a🦊 ', maybeList: [1, 2, 3]},
  {name: 'duplicates', s: 'aabaa', t: 'aa', n: 2, end: 4, list: [2, 10, 2, 1, undefined, 10], want: 2},
  {name: 'Unicode case and space', s: '\u2000İΟΣstraße\u00a0', t: 'Σ', n: 2, end: 8, list: [0, -0, 0], want: -0},
].map(row => ({maybe: row.s, maybeList: row.list, ...row, record: {word: row.s, number: row.n}}));

const examples = new Map();
function test(id, rx, js, number = false) {
  const list = examples.get(id) ?? [];
  list.push({rx, js, number});
  examples.set(id, list);
}
const s = (method, args, js) => test(`string.${method}`, `p.s.${method}(${args})`, js);
const a = (method, args, js) => test(`list.${method}`, `p.list.${method}(${args})`, js);
s('trim', '', p => p.s.trim());
s('trimStart', '', p => p.s.trimStart());
s('trimEnd', '', p => p.s.trimEnd());
s('toLowerCase', '', p => p.s.toLowerCase());
s('toUpperCase', '', p => p.s.toUpperCase());
s('includes', 'p.t, p.n', p => p.s.includes(p.t, p.n));
s('startsWith', 'p.t, p.n', p => p.s.startsWith(p.t, p.n));
s('endsWith', 'p.t, p.n', p => p.s.endsWith(p.t, p.n));
s('indexOf', 'p.t, p.n', p => p.s.indexOf(p.t, p.n));
s('lastIndexOf', 'p.t, p.n', p => p.s.lastIndexOf(p.t, p.n));
s('lastIndexOf', 'p.t', p => p.s.lastIndexOf(p.t));
s('slice', 'p.n, p.end', p => p.s.slice(p.n, p.end));
s('slice', '', p => p.s.slice());
s('substring', 'p.n, p.end', p => p.s.substring(p.n, p.end));
s('charAt', 'p.n', p => p.s.charAt(p.n));
s('at', 'p.n', p => p.s.at(p.n));
s('concat', 'p.t, p.s', p => p.s.concat(p.t, p.s));
test('string.length', 'p.s.length', p => p.s.length);
test('string.index', 'p.s[p.n]', p => p.s[p.n]);
test('list.length', 'p.list.length', p => p.list.length);
test('list.index', 'p.list[p.n]', p => p.list[p.n]);
test('list.literal', '[p.n, p.end]', p => [p.n, p.end]);
test('list.spread', '[...p.list, p.n]', p => [...p.list, p.n]);
test('record.literal', '{word: p.s, number: p.n}', p => ({word: p.s, number: p.n}));
test('record.spread', '{...p.record, word: p.t}', p => ({...p.record, word: p.t}));
test('record.field', 'p.record.word', p => p.record.word);
test('record.index', 'p.record["word"]', p => p.record['word']);
a('at', 'p.n', p => p.list.at(p.n));
a('includes', 'p.want, p.n', p => p.list.includes(p.want, p.n));
a('indexOf', 'p.want, p.n', p => p.list.indexOf(p.want, p.n));
a('lastIndexOf', 'p.want, p.n', p => p.list.lastIndexOf(p.want, p.n));
a('lastIndexOf', 'p.want', p => p.list.lastIndexOf(p.want));
a('join', 'p.t', p => p.list.join(p.t));
a('join', '', p => p.list.join());
a('slice', 'p.n, p.end', p => p.list.slice(p.n, p.end));
a('slice', '', p => p.list.slice());
a('toReversed', '', p => p.list.toReversed());
a('toSorted', '', p => p.list.toSorted());
a('toSorted', 'undefined', p => p.list.toSorted(undefined));
a('toSorted', '(x, y) => (x ?? 0) - (y ?? 0)', p => p.list.toSorted((x, y) => (x ?? 0) - (y ?? 0)));

// Always read both the index and the callback's receiver, including through an
// actual RX fn in one case so a named callback isn't silently treated as unary.
const choose = '(x, i, src) => i + src.length > 2 && x == p.want';
const pred = p => (x, i, src) => i + src.length > 2 && x === p.want;
a('find', choose, p => p.list.find(pred(p)));
a('findIndex', choose, p => p.list.findIndex(pred(p)));
a('findLast', choose, p => p.list.findLast(pred(p)));
a('filter', choose, p => p.list.filter(pred(p)));
a('some', choose, p => p.list.some(pred(p)));
a('every', choose, p => p.list.every(pred(p)));
a('map', 'describe', p => p.list.map((x, i, src) => `${x}/${i}/${src.length}`));
test('prelude.map', 'map(p.list, describe)', p => p.list.map((x, i, src) => `${x}/${i}/${src.length}`));
test('prelude.filter', `filter(p.list, ${choose})`, p => p.list.filter(pred(p)));
test('prelude.indexOf', `indexOf(p.list, ${choose})`, p => p.list.findIndex(pred(p)));
test('prelude.len', 'len(p.list)', p => p.list.length);
test('prelude.len', 'len(p.s)', p => p.s.length);
test('prelude.len', 'len(p.record)', p => Object.keys(p.record).length);
test('prelude.str', 'str(p.list)', p => JSON.stringify(p.list));
test('prelude.str', 'str(p.maybe)', p => p.maybe === undefined ? 'undefined' : p.maybe);
test('number.-', 'p.n - p.end', p => p.n - p.end, true);
test('number.*', 'p.n * p.end', p => p.n * p.end, true);
test('number./', 'p.n / p.end', p => p.n / p.end, true);
test('number.%', 'p.n % p.end', p => p.n % p.end, true);
test('number.negate', '-p.n', p => -p.n, true);
// Division exposes the sign of a zero result of negation/remainder.
test('number.negate', '1 / (-p.n)', p => 1 / -p.n, true);
test('number.%', '1 / (p.n % p.end)', p => 1 / (p.n % p.end), true);
test('value.+', 'p.n + p.end', p => p.n + p.end, true);
test('value.+', 'p.s + p.t', p => p.s + p.t);
test('value.==', 'p.n == p.end', p => p.n === p.end);
test('value.==', 'p.list == p.list', () => true);
test('value.==', 'p.maybe == p.maybeList?.[0]', p => p.maybe === p.maybeList?.[0]);
test('value.!=', 'p.n != p.end', p => p.n !== p.end);
test('value.<', 'p.n < p.end', p => p.n < p.end);
test('value.<=', 'p.n <= p.end', p => p.n <= p.end);
test('value.>', 'p.n > p.end', p => p.n > p.end);
test('value.>=', 'p.n >= p.end', p => p.n >= p.end);
test('value.<', 'p.s < p.t', p => p.s < p.t);
test('value.<=', 'p.s <= p.t', p => p.s <= p.t);
test('value.>', 'p.s > p.t', p => p.s > p.t);
test('value.>=', 'p.s >= p.t', p => p.s >= p.t);
// Indexing an empty string at zero has the static element type string,
// but its runtime value is missing and unordered on either side.
test('value.<=', 'p.s[0] <= p.t', p => p.s[0] <= p.t);
test('value.>=', 'p.t >= p.s[0]', p => p.t >= p.s[0]);
test('value.&&', 'p.n && p.end', p => p.n && p.end, true);
test('value.||', 'p.n || p.end', p => p.n || p.end, true);
test('value.not', '!p.n', p => !p.n);
test('value.conditional', 'p.n ? p.s : p.t', p => p.n ? p.s : p.t);
test('value.template', '`v:${p.maybe}:${p.n}`', p => `v:${p.maybe}:${JSON.stringify(p.n)}`);
test('optional.??', 'p.maybe ?? p.t', p => p.maybe ?? p.t);
test('optional.??', 'p.n ?? p.end', p => p.n ?? p.end, true);
test('optional.member', 'p.maybe?.length', p => p.maybe?.length);
test('optional.member', 'p.maybeList?.length', p => p.maybeList?.length);
test('optional.index', 'p.maybe?.[p.n]', p => p.maybe?.[p.n]);
test('optional.index', 'p.maybeList?.[p.n]', p => p.maybeList?.[p.n]);
test('optional.method', 'p.maybe?.trim()?.slice(p.n, p.end)', p => p.maybe?.trim()?.slice(p.n, p.end));
test('optional.method', 'p.maybeList?.slice(p.n, p.end)', p => p.maybeList?.slice(p.n, p.end));

const format = v => v === undefined ? 'undefined' : typeof v === 'string' ? v : JSON.stringify(v);
const rxValue = v => {
  if (v === undefined) return 'undefined';
  if (Object.is(v, -0)) return '(-0)';
  if (typeof v === 'number' && !Number.isFinite(v)) return Number.isNaN(v) ? '(0 / 0)'
    : v < 0 ? '(-1 / 0)' : '(1 / 0)';
  if (typeof v === 'string') return `"${v.replace(/["\\]/g, c => `\\${c}`)}"`;
  if (Array.isArray(v)) return `[${v.map(rxValue).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${k}: ${rxValue(x)}`).join(', ')}}`;
  return String(v);
};
// log is an imperative operation with its own fresh Chrome gate, not a read.
const supported = operations.filter(op => !op.refusal && op.id !== "prelude.log");
assert.equal(new Set(operations.map(op => op.id)).size, operations.length, 'duplicated operation ID');
assert.deepEqual([...examples.keys()].sort(), supported.map(op => op.id).sort(), 'one differential example per allowed operation');
const cells = supported.flatMap(op => examples.get(op.id).map((example, i) => ({
  ...example, label: `${op.id}/${i}`,
})));
const fixture = `type Sample = { name: string; s: string; t: string; n: number; end: number;
  list: (number | undefined)[]; want: number | undefined; record: {word: string; number: number};
  maybe: string | undefined; maybeList: (number | undefined)[] | undefined };
fn describe(x: number | undefined, i: number, src: (number | undefined)[]): string =>
  "" + x + "/" + i + "/" + src.length
component Row(p: Sample) {
  <section>
    ${cells.map(ex => `<p>{"${ex.label}@" + p.name + ": " + ${ex.number ? `("" + (${ex.rx}))` : `str(${ex.rx})`}}</p>`).join('\n    ')}
  </section>
}
export default component Operations() {
  cases: Sample[] = ${rxValue(corpus)}
  <main>{for item in cases { <Row name={item.name} s={item.s} t={item.t} n={item.n} end={item.end}
    list={item.list} want={item.want} record={item.record} maybe={item.maybe} maybeList={item.maybeList} /> }}</main>
}
`;
const expected = corpus.flatMap(sample => cells.map(ex => {
  const value = ex.js(sample);
  return `${ex.label}@${sample.name}: ${ex.number ? String(value) : format(value)}`.toWellFormed();
}));

const readInline = (body, pre = '') => readPlan('operations-probe.rx',
  () => `${pre}\nexport default component Probe() {\n${body}\n}`);
const rejected = operations.filter(op => op.refusal);
const disabledArgs = {
  split: '"l"', replace: '"l", "b"', replaceAll: '"l", "b"', padStart: '8', padEnd: '8',
  repeat: '2', localeCompare: '"b"', flatMap: 'x => [x]', reduce: '(x, y) => x + y',
  concat: '[1]', with: '0, 2', toFixed: '2', toString: '16',
  every: '[1], x => x > 0', sum: '[1]', fail: '"no"', fetch: '"key"',
};
const rejectedExpr = rejected.filter(op => ['method','prelude'].includes(op.form) && Object.hasOwn(disabledArgs, op.name));
assert.throws(() => readInline(`<main>${rejectedExpr.map(op => `<p>{${op.form === 'prelude' ? '' :
  {string: '"hello".', list: '[1, 2].', number: '(1.25).'}[op.receiver]}${op.name}(${disabledArgs[op.name]})}</p>`).join('')}</main>`),
  error => rejectedExpr.every(op => error.message.includes(`unsupported operation ${op.id}:`)));
for (const op of rejected.filter(op => op.form === 'global')) {
  const root = op.name.split('.')[0];
  assert.throws(() => readInline(`<p>{${op.name}(2)}</p>`), new RegExp(`UNBOUND: ${root}\\b`));
}
assert.throws(() => readInline('<button onClick={() => { log({ a: 1 }) }}>Go</button>'), /prelude.log/);
assert.throws(() => readInline('<button onClick={() => { log([1, 2]) }}>Go</button>'), /prelude.log/);
assert.throws(() => readInline('<p>{log(1)}</p>'), /IO_IN_REACTIVE/);
assert.doesNotThrow(() => readInline('<p>{log(1)}</p>', 'fn log(x: number): number => x'));
for (const [name, args] of [['until', '() => true'], ['onSettled', '() => {}'], ['onFlush', '() => {}']]) {
  assert.throws(() => readInline(`<button onClick={() => { ${name}(${args}) }}>Go</button>`), new RegExp(`\\b${name}\\b`));
}
// Lexical methods do not become native operations merely by having the same name.
assert.doesNotThrow(() => readInline('captioner = { replace: () => "local" }; <p>{captioner.replace()}</p>'));
assert.doesNotThrow(() => readInline(`
  source i := 0
  words: ("regular" | "bold")[] = ["regular", "bold"]
  layouts: {w: "fill" | "hug"; gap: number}[] = [{ w: "fill", gap: 3 }, { w: "hug", gap: 5 }]
  <main style={layouts[i]}><i style={{font: {size: 13, face: words[i]}}}>{i}</i><br/><hr/></main>
`));
assert.doesNotThrow(() => readInline('<form onSubmit={() => {}}><input type="checkbox" /></form>'));
for (const tag of ['select', 'option', 'progress', 'meter', 'datalist', 'img']) {
  assert.throws(() => readInline(`<${tag}/>`), new RegExp(`unsupported element: ${tag}\\b`));
}
assert.throws(() => readInline('<span title="hint"/>'), /unsupported attribute: span.title/);

const dir = mkdtempSync(join(tmpdir(), 'clots-operations-'));
try {
  const entry = join(dir, 'operations.rx');
  writeFileSync(entry, fixture);
  readPlan(entry, f => readFileSync(f, 'utf8'));
  const [solid] = await trace(entry, []);
  assert.equal(solid.length, expected.length, 'operation leaf count');
  for (const [i, value] of expected.entries()) assert.equal(solid[i], value, `operation ${value.split(': ')[0]}`);
  if (process.argv.includes('--native')) {
    const {generate} = await import('../../scripts/blood.mjs');
    const {compareNative} = await import('./native.mjs');
    compareNative(await generate(entry), {events: [{kind: 'mount'}],
      frames: [{nativeLeaves: expected, buttons: [], inputs: [], pending: []}]}, entry);
  }
  console.log(`${supported.length} allowed operations, ${expected.length} RX / JS comparisons; ${rejected.length} named gaps`);
} finally {
  rmSync(dir, {recursive: true, force: true});
}
