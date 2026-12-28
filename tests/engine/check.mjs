// After scripts/setup.sh and npm ci --prefix tests/engine:
//   node --conditions=browser tests/engine/check.mjs [fixture ...]
// Add --solid-only to validate the reference and event scripts without Blood.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, join, relative, resolve} from 'node:path';
import {build, checkSetup, packageFile, read, root, workspace} from '../../scripts/blood.mjs';
import {trace} from './solid.mjs';

const here = import.meta.dirname;
const appName = 'clots_app';
const args = process.argv.slice(2);
const solidOnly = args.includes('--solid-only');
const filters = args.filter(arg => arg !== '--solid-only');
const list = name => join(root, 'tests/lists', `${name}.rx`);
const local = name => join(here, `${name}.rx`);
const turns = (clicks, checkpoints) => [{clicks, checkpoints}];

const board = turns([0, 1, 0, 2], [[4, ['Gamma', 'Undo', 'End']]]);
const shelfClicks = remove => [5, 7, 0, 1, 7, remove, 4, 7];
const shelfCheckpoints = [
  // The callback reads the caller's row; an early return on Green leaves the
  // total at 3 but doesn't stop the outer click's local write.
  [2, ['3', 'Blue [1]', 'Gold [0]', 'Green [1]']],
  // Fresh Purple joins; the marked Blue and Green move with their records.
  [4, ['Gold [0]', 'Green [1]', 'Purple [0]', 'Blue [1]']],
  // Replacing Blue with its spread copy resets its local state, even though
  // all of its values still compare equal. Then click the replacement.
  [7, ['11', 'Green [1]', 'Purple [1]', 'Blue [0]']],
  [8, ['14', 'Green [1]', 'Purple [1]', 'Blue [1]']],
];

const fixtures = new Map([
  [join(root, 'examples/todo/todo.rx'), turns([0, 3, 1, 0, 1], [[5, ['Todo']]])],
  [list('board'), board],
  [list('board-identity'), board],
  [list('groups'), turns([], [[0, ['Group: Oak', 'Group: Maple', 'Group: Elm']]])],
  [list('warehouse'), turns([1, 2, 5, 1], [[3, ['Figs', 'Hold', 'Units 12']]])],
  [local('expansion'), turns([1, 0, 1], [[1, ['waiting:1']], [2, ['ready:1']], [3, ['ready:2']]])],
  [local('narrow'), turns([0, 1], [[1, ['closed', 'hello']], [2, ['closed', 'empty', 'Value:null']]])],
  [local('numbers'), turns([0, 0], [[0, ['NaN', 'Infinity', '-Infinity', '9007199254740992', '1e+21', '1e-7', '0.000001', 'raw:null:null:null', 'nan']],
    [1, ['0.30000000000000004']], [2, ['9007199254740994']]])],
  [local('words'), turns([0], [[0, ['n: 2', 'Hello you, world!', 'r', 'rl']], [1, ['n: 3', 'Hello you, 🦊hi!', 'h', '�h', 'pair:🦊:🦊']]])],
  [local('truth'), turns([0], [[0, ['zero', 'blank', '0', '8', 'leftundefinedright', 'absent', 'b', 'c']], [1, ['nz', 'full']]])],
  [local('optional-callback'), turns([0, 1], [[1, ['pass', 'pick', '0']], [2, ['pass', 'pick', '1']]])],
  [local('missing'), turns([0], [[1, ['?:x:x!', 'set:x:x!']]])],
  [local('keys'), turns([1, 3, 3, 0, 2], [[4, ['x:1', 'y:0', 'z:2']], [5, ['x:1', 'y:1', 'z:2']]])],
  [local('growth'), [0, 1].map(button => ({name: button ? 'copy' : 'path', clicks: [button, button],
    checkpoints: [[1, ['2', 'set', '3', '8']], [2, ['3', 'set', '3', '8', '8']]]}))],
  [local('drafts'), turns([0, 1, 0], [[1, ['5', '13']], [3, ['5', '28', '2', '4']]])],
  [local('projection'), turns([2, 0, 1, 3, 0], [
    [0, ['Fig', '1:Fi:0', '2:Pe:0']], [2, ['None', '1:Pl:1', '2:Pe:0']], [5, ['Pear', '1:Pl:1', '2:Pe:1']],
  ])],
  [local('style'), turns([0, 0], [[0, ['Off']], [1, ['On']], [2, ['Off']]])],
  [local('nested'), turns([3, 4, 1, 2, 3, 0, 1, 0, 4, 0, 0, 2], [
    [3, ['2', 'Bc:1', 'Aa:0', 'Ab:1']], [6, ['4', 'Gone', 'B', 'Gone', 'A']],
    [12, ['6', 'Aa:1', 'Ab:0', 'Bc:0']],
  ])],
  [local('reads'), turns([3, 0, 2, 3, 1, 0], [[2, ['A:1']], [5, ['B!:1']], [6, ['B!!:0']]])],
  [local('panels'), turns([2, 3, 4, 6, 0, 4, 0, 1, 0, 1, 0, 2], [
    // Both arms are marked before removal, and both re-enter fresh. The
    // always-mounted sibling and its rows keep state across both switches.
    [6, ['Hidden', 'Picked', 'Picked', 'Picked', 'View:Hidden.']],
    [7, ['Back', 'Picked', 'Picked', 'Other', 'up', 'down', 'View:Back.']],
    [9, ['Clear', 'Picked', 'Picked', 'Offline', 'View:Hidden.']],
  ])],
  [local('occurrences'), turns([4, 6, 6, 0, 1, 2, 3, 7], [
    [4, ['echo', 'echo ×1!', 'echo', 'echo ×2!', 'tail', 'tail ×0!', 'middle', 'middle ×0!']],
    [5, ['tail', 'tail ×0!', 'echo', 'echo ×1!', 'middle', 'middle ×0!']],
    [7, ['echo', 'echo ×0!', 'echo', 'echo ×0!', 'End of queue']],
  ])],
  [local('shelves'), [
    {name: 'filter', clicks: shelfClicks(2), checkpoints: shelfCheckpoints},
    {name: 'method', clicks: shelfClicks(3), checkpoints: shelfCheckpoints},
  ]],
]);

const matches = (file, arg) => [basename(file, '.rx'), basename(file), relative(root, file), file].includes(arg) ||
  file === resolve(arg);
for (const arg of filters) {
  assert.ok([...fixtures.keys()].some(file => matches(file, arg)),
    `unknown fixture ${arg}; choose ${[...fixtures.keys()].map(file => basename(file, '.rx')).join(', ')}`);
}
checkSetup({blood: !solidOnly});
const selected = [...fixtures].filter(([file]) => !filters.length || filters.some(arg => matches(file, arg)));

async function reference(file, {clicks, checkpoints, name = 'clicks'}) {
  const label = `${basename(file)} (${name})`;
  const frames = await trace(file, clicks);
  assert.equal(frames.length, clicks.length + 1, label);
  for (const [step, leaves] of checkpoints) {
    const frame = frames[step];
    assert.ok(frame?.some((_, offset) => leaves.every((leaf, i) => frame[offset + i] === leaf)),
      `${label} Solid frame ${step} did not reach ${JSON.stringify(leaves)}: ${JSON.stringify(frame)}`);
  }
  return {clicks, frames, label};
}

const utf8 = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
function decodeFrame(line) {
  if (line === '') return [];
  // main.blood writes a hex word plus one space per visible text leaf.
  assert.match(line, /^(?:(?:[0-9a-f]{2})+ )+$/);
  return line.slice(0, -1).split(' ').map(word => utf8.decode(Buffer.from(word, 'hex')));
}

async function compare(file, cases) {
  // Load native-only pieces here so the Solid oracle also runs on its own.
  const {readPlan} = await import('../../frontend/reader/read.ts');
  const {generate} = await import('../../generator/engine/generate.mjs');
  const {code} = generate(readPlan(file, read));
  const out = mkdtempSync(join(tmpdir(), 'clots-engine-'));
  try {
    workspace(out);
    const app = join(out, 'apps', appName), binary = join(out, 'app');
    mkdirSync(app);
    writeFileSync(join(app, 'package.blood'), packageFile(appName));
    writeFileSync(join(app, 'generated.blood'), code);
    copyFileSync(join(here, 'main.blood'), join(app, 'main.blood'));
    build(out, appName, binary);
    for (const {clicks, frames, label} of cases) {
      const lines = execFileSync(binary, clicks.map(String), {encoding: 'utf8'}).split('\n');
      assert.equal(lines.pop(), '', `${label}: incomplete final frame`);
      assert.equal(lines.length, frames.length, `${label}: frame count`);
      for (const [step, line] of lines.entries()) {
        const after = step ? `button ${clicks[step - 1]}` : 'mount';
        assert.deepEqual(decodeFrame(line), frames[step], `${label} frame ${step}: ${after}`);
      }
    }
  } finally {
    rmSync(out, {recursive: true, force: true});
  }
}

for (const [file, runs] of selected) {
  const cases = [];
  for (const run of runs) cases.push(await reference(file, run));
  // Multiple scripts for one fixture are equivalent spellings of the same
  // write. Verify that the very same frames follow each of them.
  for (const alternate of cases.slice(1)) {
    assert.deepEqual(alternate.frames, cases[0].frames, `${alternate.label} differs from ${cases[0].label}`);
  }
  if (!solidOnly) await compare(file, cases);
  const count = cases.reduce((n, test) => n + test.frames.length, 0);
  console.log(`${basename(file)}: ${count} frames ${solidOnly ? 'verified on' : 'match'} Solid 2.0.6`);
}
