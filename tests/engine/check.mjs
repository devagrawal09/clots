// After scripts/setup.sh and npm ci --prefix tests/engine:
//   node --conditions=browser tests/engine/check.mjs [fixture ...]
// Add --solid-only to validate the reference and event scripts without Blood.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, join, relative, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, root, workspace} from '../../scripts/blood.mjs';
import {traceFrames} from './solid.mjs';

const here = import.meta.dirname;
const appName = 'clots_app';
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
  [local('presentation-cycle'), turns([0, 0], [[0, ['Inspector', 'Stable sibling']]])],
  [local('fieldset'), turns([1, 2, 0, 1, 0, 1], [
    [1, ['Count 0']], [2, ['Count 10']], [4, ['Count 11']], [6, ['Count 11']],
  ])],
  [local('sort-ties'), turns([0, 1])],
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

async function reference(file, {clicks, checkpoints = [], name = 'clicks'}, palette, dark) {
  const label = `${basename(file)} (${name})`;
  const frames = await traceFrames(file, clicks, palette, dark);
  assert.equal(frames.length, clicks.length + 1, label);
  for (const [step, leaves] of checkpoints) {
    const frame = frames[step]?.leaves;
    assert.ok(frame?.some((_, offset) => leaves.every((leaf, i) => frame[offset + i] === leaf)),
      `${label} Solid frame ${step} did not reach ${JSON.stringify(leaves)}: ${JSON.stringify(frame)}`);
  }
  return {clicks, frames, label};
}

const utf8 = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
const text = word => {
  assert.match(word, /^(?:[0-9a-f]{2})*$/);
  return utf8.decode(Buffer.from(word, 'hex'));
};
const float = word => {
  assert.match(word, /^[0-9a-f]{8}$/);
  return Buffer.from(word, 'hex').readFloatBE();
};
const channels = ['r', 'g', 'b', 'a'];
const paletteKeys = ['bg', 'surface', 'border', 'text', 'muted', 'subtle', 'accent'];
const palette = values => Object.fromEntries(paletteKeys.map((k, i) => [k, values[i]]));
const rgba = word => {
  if (word === '-') return null;
  assert.match(word, /^[0-9a-f]{32}$/);
  return Object.fromEntries(channels.map((k, i) => [k, float(word.slice(8*i, 8*i+8))]));
};
// The standalone Solid-only command has no Blood process to sample. Normal
// comparisons always take the exact f32 channels from ui.Theme in the harness.
const rgb = hex => Object.fromEntries(channels.map((k, i) => {
  const s = ((hex >> (16-8*i)) & 255) / 255;
  return [k, i === 3 ? 1 : Math.fround(s <= .04045 ? s / 12.92 : ((s + .055) / 1.055)**2.4)];
}));
const solidPalettes = [
  [0xffffff, 0xf4f4f5, 0xe4e4e7, 0x18181b, 0x52525b, 0x71717a, 0xdc2626],
  [0x111113, 0x18181b, 0x27272a, 0xf4f4f5, 0xa1a1aa, 0x71717a, 0xdc2626],
].map(colors => palette(colors.map(rgb)));

const size = word => word.startsWith('f') && word !== 'fill' ? float(word.slice(1)) : word;
export function decodePalettes(stdout) {
  const palettes = stdout.trim().split('\n').map(line => {
    const colors = line.trim().split(' ').map(rgba);
    assert.equal(colors.length, paletteKeys.length, 'incomplete UI palette');
    assert.ok(colors.every(Boolean), 'missing UI palette color');
    return palette(colors);
  });
  assert.equal(palettes.length, 2, 'expected light and dark UI palettes');
  return palettes;
}

export function decodeStyle(words) {
  const [direction, scroll, w, h, gap, minW, minH, maxW, maxH, left, top, right, bottom,
    radius, borderWidth, opacity, font, align, justify, face, bg, hoverBg, pressedBg, border, color] = words;
  assert.equal(words.length, 25);
  return {
    direction, scroll: scroll === '1', w: size(w), h: size(h), gap: float(gap),
    minW: float(minW), minH: float(minH), maxW: float(maxW), maxH: float(maxH),
    pad: {left: float(left), top: float(top), right: float(right), bottom: float(bottom)},
    radius: float(radius), borderWidth: float(borderWidth), opacity: float(opacity),
    font: {size: float(font), face}, align, justify,
    bg: rgba(bg), hoverBg: rgba(hoverBg), pressedBg: rgba(pressedBg), border: rgba(border), color: rgba(color),
  };
}
const f32 = value => Math.fround(value);
const valid = n => n >= 0 && Number.isFinite(f32(n));
const points = value => valid(value) ? f32(value) : 0;
const unit = value => Math.min(1, points(value));
const presentationDefaults = {
  direction: 'col', scroll: false, gap: 0, minW: 0, minH: 0, maxW: 0, maxH: 0,
  pad: {left: 0, top: 0, right: 0, bottom: 0}, radius: 0, borderWidth: 0, opacity: 1,
  font: {size: 0, face: 'regular'}, align: 'start', justify: 'start',
  bg: null, hoverBg: null, pressedBg: null, border: null, color: null,
};
function expectedStyle(style) {
  // Compare style defaults too, so removing a property must clear it.
  // Unspecified width/height belong to the widget, not the style object.
  return {...presentationDefaults, ...Object.fromEntries(Object.entries(style ?? {}).filter(([, v]) => v != null).map(([k, v]) => {
    if (typeof v === 'number' && !valid(v)) {
      if (k === 'w' || k === 'h') return [k, k === 'w' ? 'fill' : 'hug'];
      return [k, presentationDefaults[k]];
    }
    if (k === 'font') return [k, typeof v === 'number' ? {size: points(v), face: 'regular'}
      : {size: points(v.size), face: v.face ?? 'regular'}];
    if (k === 'pad') return [k, Object.fromEntries(['left', 'top', 'right', 'bottom']
      .map(side => [side, points(typeof v === 'number' ? v : v[side])]))];
    if (k === 'opacity') return [k, unit(v)];
    if (typeof v === 'number') return [k, points(v)];
    if (typeof v === 'object') return [k, Object.fromEntries(channels.map(c => [c, unit(v[c])]))];
    return [k, v];
  }))};
}

export function compareStyles(native, solid, at) {
  assert.equal(native.length, solid.length, `${at} (styled node count)`);
  for (const [n, style] of solid.entries()) {
    const expected = expectedStyle(style);
    const actual = Object.fromEntries(Object.keys(expected).map(k => [k, native[n][k]]));
    assert.deepEqual(actual, expected, `${at} (style ${n})`);
  }
}

function decodeFrames(stdout) {
  const blocks = stdout.split('\n\n'), ids = new Map();
  assert.equal(blocks.pop(), '');
  return blocks.map(block => {
    const frame = {leaves: [], controls: [], rows: [], styles: []};
    for (const line of block.split('\n')) {
      const [tag, a, b, ...tail] = line.split(' ');
      if (tag === 'D') frame.dark = a === '1';
      else if (tag === 'T') {
        const leaf = text(a);
        if (leaf) frame.leaves.push(leaf);
      } else if (tag === 'R') {
        assert.match(b, /^\d+:\d+$/);
        if (!ids.has(b)) ids.set(b, ids.size + 1);
        frame.rows.push([Number(a), ids.get(b)]);
      } else if (tag === 'S') frame.styles.push(decodeStyle([a, b, ...tail]));
      else {
        assert.ok(['B', 'C', 'I'].includes(tag), `unknown frame line: ${line}`);
        const kind = tag === 'B' ? 'button' : tag === 'C' ? 'checkbox' : 'field';
        const [value] = tail;
        frame.controls.push({kind, disabled: a === '1', name: b === '-' ? null : text(b),
          ...(tag === 'B' ? {text: text(value)} : tag === 'C' ? {checked: value === '1'} : {value: text(value)})});
      }
    }
    assert.equal(typeof frame.dark, 'boolean', 'missing published theme');
    return frame;
  });
}

function compare(binary, {clicks, frames, label}, dark) {
  const mode = dark ? 'dark' : 'light';
  const run = spawnSync(binary, [mode, ...clicks.map(String)], {encoding: 'utf8', maxBuffer: 32*1024*1024});
  if (run.error) throw run.error;
  const end = run.stdout.lastIndexOf('\n\n');
  const got = decodeFrames(run.status === 0 ? run.stdout : end < 0 ? '' : run.stdout.slice(0, end + 2));
  assert.ok(got.length <= frames.length, `${label}: unexpected native frame count`);
  for (const [i, native] of got.entries()) {
    const solid = frames[i];
    const at = `${label} ${mode} frame ${i}: ${i ? `button ${clicks[i-1]}` : 'mount'}`;
    for (const key of ['dark', 'leaves', 'controls', 'rows']) assert.deepEqual(native[key], solid[key], `${at} (${key})`);
    compareStyles(native.styles, solid.styles, at);
  }
  assert.equal(run.status, 0, `${label} ${mode}: native exit ${run.status ?? run.signal} after ${got.length} frames\n${run.stderr}`);
  assert.equal(got.length, frames.length, `${label} ${mode}: frame count`);
}

const matches = (file, arg) => [basename(file, '.rx'), basename(file), relative(root, file), file].includes(arg) ||
  file === resolve(arg);

export async function runFixtures({args = [], cases: ownCases = fixtures} = {}) {
  const solidOnly = args.includes('--solid-only');
  const keepGoing = args.includes('--keep-going');
  const filters = args.filter(arg => arg !== '--solid-only' && arg !== '--keep-going');
  for (const arg of filters) assert.ok([...ownCases.keys()].some(file => matches(file, arg)),
    `unknown fixture ${arg}; choose ${[...ownCases.keys()].map(file => basename(file, '.rx')).join(', ')}`);
  checkSetup({blood: !solidOnly});
  // One workspace and DB, built serially and discarded after the suite.
  const out = solidOnly ? null : mkdtempSync(join(tmpdir(), 'clots-engine-'));
  const failures = [];
  try {
    const app = out && join(out, 'apps', appName), binary = out && join(out, 'app');
    if (out) {
      workspace(out);
      mkdirSync(app);
      writeFileSync(join(app, 'package.blood'), packageFile(appName));
      copyFileSync(join(here, 'main.blood'), join(app, 'main.blood'));
      copyFileSync(join(here, 'presentation.blood'), join(app, 'presentation.blood'));
    }
    for (const [file, runs] of ownCases) {
      if (filters.length && !filters.some(arg => matches(file, arg))) continue;
      try {
        let palettes = solidPalettes;
        if (out) {
          const {code} = await generate(file);
          if (file === join(root, 'examples/todo/todo.rx')) {
            const saved = readFileSync(join(root, 'examples/todo/generated.blood'));
            assert.ok(saved.equals(Buffer.from(code)), 'stale examples/todo/generated.blood; regenerate with scripts/build-app.mjs --print');
          }
          writeFileSync(join(app, 'generated.blood'), code);
          build(out, appName, binary);
          palettes = decodePalettes(execFileSync(binary, ['palette'], {encoding: 'utf8'}));
        }
        let count = 0;
        for (const [i, colors] of palettes.entries()) {
          const cases = [];
          for (const run of runs) cases.push(await reference(file, run, colors, i === 1));
          // Multiple scripts for this fixture spell an equivalent write.
          for (const alternate of cases.slice(1)) {
            assert.deepEqual(alternate.frames, cases[0].frames, `${alternate.label} differs from ${cases[0].label}`);
          }
          if (out) for (const test of cases) compare(binary, test, i === 1);
          count += cases.reduce((total, test) => total + test.frames.length, 0);
        }
        console.log(`${basename(file)}: ${count} light/dark frames ${solidOnly ? 'verified on' : 'match'} Solid 2.0.6`);
      } catch (error) {
        if (!keepGoing) throw error;
        failures.push(file);
        console.error(error);
      }
    }
  } finally {
    if (out) rmSync(out, {recursive: true, force: true});
  }
  assert.deepEqual(failures, [], 'fixture failures');
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const rules = join(here, 'rules/cases.mjs');
  if (existsSync(rules)) {
    const {default: cases} = await import(new URL('./rules/cases.mjs', import.meta.url));
    for (const [name, clicks] of cases) fixtures.set(join(here, 'rules', `${name}.rx`), turns(clicks));
  }
  await runFixtures({args: process.argv.slice(2)});
}
