#!/usr/bin/env node
// Compare the generated issue tracker with the same app written by hand on Blood's own UI toolkit.
//
//   node --conditions=browser scripts/check-tracker.mjs OUT [ISSUES ...]
//
// Both programs run the same steps (examples/tracker/steps.blood) without a window. After every
// step the drawing commands, the accessibility tree and the hit-test results must be the same,
// byte for byte. It does this with every row built and with only the visible rows built, for rows
// of one height and for rows whose titles wrap. ISSUES is the length of the list: 120 if not given.
// Before that it runs examples/tracker/pending.blood: actions while a save is pending.
// Needs scripts/setup.sh, BLOOD_SRC and BLOOD_BIN. OUT is a new directory for the builds.
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {build, checkSetup, packageFile, read, root, workspace} from './blood.mjs';

// The stock tracker comparison still needs the legacy window and host ABI.
import {loadTsxModules} from '../frontend/tsx/modules.ts';
import {resolvePlanV2} from '../frontend/plan/resolve-v2.ts';
import {generate as legacy} from '../generator/generate.mjs';
function generate(entry, options) {
  const settings = {compose: true};
  return legacy(resolvePlanV2(loadTsxModules(entry, read, settings), settings), options);
}

const here = join(root, 'examples/tracker');
const CHANNELS = ['draw', 'a11y', 'hit'];
const [output, ...counts] = process.argv.slice(2);
const fail = message => { console.error(`check-tracker: ${message}`); process.exit(1); };
const sizes = counts.length ? counts.map(Number) : [120];
if (!output) fail('usage: check-tracker.mjs OUT [ISSUES ...]');
if (sizes.some(n => !Number.isSafeInteger(n) || n < 120 || n % 2)) fail('ISSUES must be even numbers from 120 up');
const out = resolve(output);

/** Write one app into the workspace and build it. */
function app(name, binary, files) {
  const dir = join(out, 'apps', name);
  mkdirSync(dir, {recursive: true});
  for (const file of readdirSync(dir)) writeFileSync(join(dir, file), `namespace ${name}\n`);
  for (const file of ['output.blood', 'steps.blood']) {
    writeFileSync(join(dir, `shared_${file}`), read(join(here, file)).replaceAll('@APP@', name));
  }
  writeFileSync(join(dir, 'package.blood'), packageFile(name));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  build(out, name, join(out, binary));
}

const stock = Object.fromEntries(readdirSync(join(here, 'stock')).map(file => [file, read(join(here, 'stock', file))]));
const profile = viewport => `namespace tracker_stock\n// Build only the visible rows, with the toolkit's own list.\nconst VIEWPORT: bool = ${viewport}\n`;

/** The records a program prints, in order. Everything must be well formed. */
async function* records(binary, args, label) {
  const child = spawn(join(out, binary), args, {stdio: ['ignore', 'pipe', 'inherit']});
  const done = new Promise((ok, bad) => { child.on('error', bad); child.on('close', ok); });
  try {
    for await (const line of createInterface({input: child.stdout, crlfDelay: Infinity})) {
      const [tag, step, channel, ...rest] = line.split('\t');
      if (tag !== 'SNAPSHOT' || !CHANNELS.includes(channel) || !rest.length) throw Error(`${label}: unexpected line ${line.slice(0, 200)}`);
      yield {step, channel, line};
    }
    const status = await done;
    if (status !== 0) throw Error(`${label}: exit ${status}`);
  } finally {
    child.kill();
  }
}

/** Run both programs side by side. Returns the first difference, or what was compared. */
async function compare(left, right, steps) {
  const a = records(...left), b = records(...right);
  const seen = new Set();
  let count = 0;
  try {
    while (true) {
      const [x, y] = await Promise.all([a.next(), b.next()]);
      if (x.done && y.done) break;
      if (x.done || y.done || x.value.line !== y.value.line) {
        const {step, channel} = (x.value ?? y.value);
        return {different: `${step}/${channel}`, left: x.value?.line, right: y.value?.line};
      }
      seen.add(`${x.value.step}/${x.value.channel}`);
      count++;
    }
  } finally {
    await a.return();
    await b.return();
  }
  // Two programs that both print nothing must not pass.
  const missing = steps.flatMap(step => CHANNELS.map(channel => `${step}/${channel}`)).filter(key => !seen.has(key));
  if (missing.length) throw Error(`no output for ${missing.slice(0, 5).join(', ')}`);
  return {count};
}

/** What examples/tracker/pending.blood must print: the action, "ok" or the reason it was ignored, the rows on screen. */
const PENDING = `take 1: ok, issue 1:me, task 2:alex, issue 3:, task 4:alex
delete 2: ok, issue 1:me, task 2:alex, issue 3:, task 4:alex
search task: clots: hosted search requires a settled list order, issue 1:me, task 2:alex, issue 3:, task 4:alex
new: ok, issue 1:me, task 2:alex, issue 3:, task 4:alex
new: ok, issue 1:me, task 2:alex, issue 3:, task 4:alex
saved: ok, issue 1:sam, issue 3:, task 4:alex, issue 5:, task 6:alex
new: ok, issue 1:sam, issue 3:, task 4:alex, issue 5:, task 6:alex, issue 7:
search task: ok, task 2:alex, task 4:alex
take 2: ok, task 2:me, task 4:alex
take 4: ok, task 2:me, task 4:me
not saved: ok, task 2:me, task 4:me
search issue: ok, task 2:me, task 4:me
new: ok, task 2:me, task 4:me
saved: ok, issue 1:, issue 3:, issue 5:
`;

try {
  checkSetup();
  if (existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty`);
  const names = [...read(join(here, 'steps.blood')).split('= [')[1].split(']')[0].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const steps = {fixed: names, wrapping: [...names.slice(0, -1), 'title-grow', 'resize-narrow', names.at(-1)]};
  const sheet = JSON.parse(read(join(here, 'tracker.json')));
  const host = read(join(here, 'host.blood'));
  workspace(out);
  app('tracker_stock', 'stock-full', {...stock, 'profile.blood': profile(false)});
  app('tracker_stock', 'stock-virtual', {...stock, 'profile.blood': profile(true)});
  const full = await generate(join(here, 'tracker.rx'), {sheet});
  app('clots_app', 'clots-full', {'generated.blood': full.code, 'host.blood': host, 'main.blood': read(join(here, 'full.blood'))});
  const virtual = await generate(join(here, 'tracker.rx'),
    {sheet: {...sheet, window: JSON.parse(read(join(here, 'virtual.json')))}, window: true});
  app('clots_app', 'clots-virtual', {'generated.blood': virtual.code, 'window.blood': virtual.window,
    'host.blood': host, 'main.blood': read(join(here, 'virtual.blood'))});

  app('clots_app', 'clots-pending', {'generated.blood': full.code, 'host.blood': host, 'main.blood': read(join(here, 'pending.blood'))});

  const pending = spawnSync(join(out, 'clots-pending'), {encoding: 'utf8'});
  if (pending.status !== 0 || pending.stdout !== PENDING) throw Error(`actions while a save is pending: exit ${pending.status}\n${pending.stderr}${pending.stdout}`);
  console.log(`as expected: ${PENDING.trim().split('\n').length} actions, most of them while a save is pending`);

  // The check has to be able to fail: one wrong title must show up in the first drawing.
  const control = await compare(['stock-full', ['fixed', '120', 'wrong'], 'stock with a mistake'],
    ['clots-full', ['fixed', '120'], 'clots'], steps.fixed);
  if (control.different !== 'first/draw') throw Error(`a wrong title was not noticed (${JSON.stringify(control)})`);
  console.log('a deliberate mistake is noticed: first/draw');

  for (const rows of ['full', 'virtual']) for (const kind of ['fixed', 'wrapping']) for (const n of sizes) {
    const label = `${rows === 'full' ? 'every row built' : 'visible rows only'}, ${kind} rows, ${n} issues`;
    const args = [kind, String(n)];
    const result = await compare([`stock-${rows}`, args, 'stock'], [`clots-${rows}`, args, 'clots'], steps[kind]);
    if (result.different) throw Error(`${label}: different at ${result.different}\n  stock: ${result.left}\n  clots: ${result.right}`);
    console.log(`same: ${label} (${steps[kind].length} steps, ${result.count} records)`);
  }
} catch (error) {
  fail(error.message);
}
