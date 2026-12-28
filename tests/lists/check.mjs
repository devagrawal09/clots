// Compare generated lists with the same lists written by hand on Blood's own UI toolkit.
//
//   node --conditions=browser tests/lists/check.mjs OUT
//
// After every change the elements, drawing commands, accessibility tree and hit-test results must be
// the same, byte for byte. It also counts the work done for one change in a list of 100 and of 10,000
// rows, and fails if the counts grow with the list. Nothing is timed and no window opens. Needs
// scripts/setup.sh, BLOOD_SRC and BLOOD_BIN. OUT is a new directory for the build.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {loadTsxModules} from '../../frontend/tsx/modules.ts';
import {resolvePlanV2} from '../../frontend/plan/resolve-v2.ts';
import {generate} from '../../generator/generate.mjs';
import {build, checkSetup, packageFile, read, root, workspace} from '../../scripts/blood.mjs';

const here = import.meta.dirname;
const opts = {compose: true};
const fixture = (name, ext) => read(join(here, `${name}.${ext}`));
checkSetup();
if (!process.argv[2]) throw Error('usage: check.mjs OUT');
const stage = resolve(process.argv[2]);
if (existsSync(stage) && readdirSync(stage).length) throw Error(`${stage} is not empty`);

function resolveRx(name, text) {
  const entry = join(here, `${name}.rx`);
  return resolvePlanV2(loadTsxModules(entry, file => file === entry ? text : undefined, opts), opts);
}

const warehouse = resolveRx('warehouse', fixture('warehouse', 'rx'));
const boardRx = fixture('board', 'rx');
const board = resolveRx('board', boardRx);
const identityRx = boardRx
  .replace('  <section>', '  cards = map(board.cards, entry => entry);\n\n  <section>')
  .replace('for card in board.cards', 'for card in cards');
const board_identity = resolveRx('board_identity', identityRx);
assert.deepEqual(board_identity.memos[0]?.value?.body, {op: 'local', name: 'entry'});
assert.deepEqual(board_identity.markup[0].children[1].each, {op: 'read', source: 'cards'});
const authoredMap = fixture('groups', 'rx');
assert.throws(() => resolveRx('groups', authoredMap), /UNSTABLE_LIST_IDENTITY.*ST-4b/);
// The frontend refuses a list that is mapped into new records. The generator can handle one, so
// build that plan by hand: check the same component without it, then point the list at the map.
const groups = resolveRx('groups', authoredMap
  .replace('serial: -3', 'serial: 3')
  .replace('for entry in labels', 'for entry in groups.entries')
  .replace('{entry.label}', '{entry.name}'));
assert.equal(groups.memos[0].name, 'labels');
assert.equal(groups.memos[0].value.op, 'map');
const serial = groups.sources[0].seed.fields[0].value.items[0].fields[0];
assert.deepEqual(serial, {key: 'serial', value: {op: 'literal', value: 3}});
serial.value.value = -3; // The frontend does not read a negative literal.
const loop = groups.markup[0].children[1];
assert.equal(loop.kind, 'for');
assert.deepEqual(loop.each, {op: 'get', object: {op: 'read', source: 'groups'}, key: 'entries'});
loop.each = {op: 'read', source: 'labels'};
const label = loop.children[0].children[0].children[0].value;
assert.deepEqual(label, {op: 'get', object: {op: 'local', name: 'entry'}, key: 'name'});
label.key = 'label';

workspace(stage);
const app = join(stage, 'apps/lists');
mkdirSync(app);
const put = (file, text) => writeFileSync(join(app, file), text);
for (const [name, plan] of Object.entries({board, board_identity, groups, warehouse})) {
  const sheet = JSON.parse(fixture(name === 'board_identity' ? 'board' : name, 'json'));
  const {code} = generate(plan, {sheet});
  assert.match(code, /^namespace clots_app\b/m);
  put(`${name}_clots.blood`, code.replace(/^namespace clots_app\b/m, `namespace ${name}_clots`));
}

put('package.blood', packageFile('lists'));
for (const file of ['main.blood', 'stock.blood', 'cases.blood', 'field.blood', 'window_input.blood']) put(file, read(join(here, file)));
// Run the same turns against both versions of the board.
const cases = read(join(here, 'cases.blood'));
const boardEnd = cases.indexOf('fn groups_turn(');
assert.ok(boardEnd > 0);
put('identity_cases.blood', cases.slice(0, boardEnd)
  .replace(/\bboard_(turn|seed|case)\b/g, 'identity_$1')
  .replace(/\bboard_clots\b/g, 'board_identity_clots')
  .replaceAll('"board.', '"identity.'));

put('output.blood', read(join(root, 'examples/tracker/output.blood')).replaceAll('@APP@', 'lists'));
const binary = join(stage, 'lists');
build(stage, 'lists', binary);
function run(args, status) {
  const result = spawnSync(binary, args, {encoding: 'utf8', maxBuffer: 256 * 1024 * 1024});
  if (result.error) throw result.error;
  assert.equal(result.status, status, `exit ${result.status}\n${result.stdout.slice(0, 4000)}${result.stderr}`);
  return result.stdout;
}
const passing = run([], 0);
const lines = passing.trim().split('\n');
const records = [100, 10000].flatMap(n => [
  `counts ${n} patch 3 1 0 0 0`,
  `counts ${n} insert 7 4 0 0 1`,
  `counts ${n} remove 3 1 3 3 1`,
]);
const boardTurns = ['mount', 'toggle', 'patch', 'insert-middle', 'remove', 'replace-order', 'reinsert',
  'toggle-reinserted', 'insert-end', 'rejected', 'empty'];
const expected = [
  ...['board', 'identity'].flatMap(app => boardTurns.map(turn => `${app}.${turn}`)),
  'groups.mount', 'groups.patch', 'groups.insert-zero', 'groups.remove', 'groups.replace-order', 'groups.replace-equal',
  'groups.insert-start', 'groups.insert-end', 'groups.replace-mixed',
].map(checkpoint => `pass ${checkpoint}`).concat(records);
assert.deepEqual(lines.filter(line => /^(pass|counts) /.test(line)), expected);
// Each line is a channel, the list length, the change, and its counts.
function readWork(channel, width) {
  const measurements = new Map();
  for (const line of lines.filter(line => line.startsWith(`${channel} `))) {
    const [, size, step, ...values] = line.split(' ');
    const name = `${size} ${step}`;
    assert.ok(!measurements.has(name), `duplicate ${channel} row: ${name}`);
    assert.ok(values.length === width && values.every(v => /^\d+$/.test(v) && Number.isSafeInteger(Number(v))),
      `malformed ${channel} row: ${line}`);
    measurements.set(name, values.map(Number));
  }
  assert.deepEqual([...measurements.keys()], [100, 10000].flatMap(n =>
    ['patch', 'insert', 'remove'].map(step => `${n} ${step}`)));
  return measurements;
}
assert.equal(lines.length, expected.length + 8 * records.length);
const wrong = run(['wrong'], 1);
assert.match(wrong, /^snapshot mismatch at board\.mount\n/);
const [, stock, retained, fresh] = wrong.split(/^--- (?:stock|retained|fresh) ---\n/m);
for (const channel of ['topology', 'draw', 'a11y']) {
  const lines = text => text.split('\n').filter(line => line.startsWith(`SNAPSHOT\tboard.mount\t${channel}\t`));
  assert.notDeepEqual(lines(stock), lines(retained), `a wrong title was not noticed: ${channel}`);
  assert.deepEqual(lines(retained), lines(fresh), `a wrong title in the stock app changed clots: ${channel}`);
}
for (const line of lines) if (line.startsWith('pass ')) console.log(line.replace('pass', 'same:'));
console.log('a deliberate mistake is noticed: topology, draw, a11y');
for (const prefix of ['', 'warehouse-']) {
  const work = readWork(prefix + 'work', 5);
  const ax = readWork(prefix + 'ax', 5);
  const paint = readWork(prefix + 'paint', 6);
  for (const [key, [quads, runs]] of paint) {
    const [size, step] = key.split(' ');
    const n = Number(size) + Number(step === 'insert');
    assert.equal(quads, n * (prefix ? 2 : 1), `${prefix}${key}: unclipped surfaces`);
    assert.equal(runs, 2 + n * (prefix ? 3 : 2), `${prefix}${key}: unclipped glyph runs`);
  }
  const spans = readWork(prefix + 'span', 2);
  for (const [key, [rebuilt, sent, , , geometry]] of ax) {
    assert.ok(sent > 0, `${prefix}${key}: missing accessibility delta nodes`);
    // Even a label edit can resize a node. The Warehouse label has a fixed
    // box; make sure this still exercises the unchanged-geometry check.
    if (prefix && key.endsWith(' patch')) assert.equal(geometry, 0, `${prefix}${key}: geometry changed`);
    if (!geometry) {
      assert.equal(rebuilt, sent, `${prefix}${key}: accessibility records rebuilt but not sent`);
    }
  }
  // Walking the scene does not require rewriting its unchanged draw data.
  const smallBytes = paint.get('100 patch')[4], largeBytes = paint.get('10000 patch')[4];
  assert.ok(smallBytes > 0 && largeBytes > 0 && largeBytes <= smallBytes + 8,
    `${prefix || 'board-'}paint patch rewritten bytes: ${smallBytes} -> ${largeBytes}`);
  const names = ['layout.measured', 'layout.placed', 'layout.moved', 'projection.nodes_visited', 'projection.nodes_projected'];
  const growth = [];
  for (const step of ['patch', 'insert', 'remove']) {
    if (step !== 'patch') for (const n of [100,10000]) {
      const [runs, fallback] = spans.get(`${n} ${step}`);
      assert.ok(runs > 0 && fallback === 0, `${step} ${n} did not publish an indexed run`);
    }
    const small = work.get(`100 ${step}`), large = work.get(`10000 ${step}`);
    for (const [i, name] of names.entries()) {
      // Unclipped inserts/removes can move the suffix; the Board label can
      // resize, so projection visits its scene as well. Keep the remaining
      // bounds, with headroom for deeper order indexes.
      if (i >= 3 && step !== 'patch') continue;
      if (i === 3 && !prefix && step === 'patch') continue;
      if (large[i] > small[i] + 32) growth.push(`${step} ${name}: ${small[i]} -> ${large[i]}`);
    }
  }
  assert.equal(growth.length, 0, `unbounded ${prefix || 'board-'}engine work:\n${growth.join('\n')}`);
}
console.log('layout, projection and drawing work checks passed');
