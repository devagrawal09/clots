// Headless native differential for mount, click and typed host reply traces.
//   node --conditions=browser tests/engine/notes.mjs m2 > ORACLE.json
//   node --conditions=browser tests/engine/native.mjs ENTRY.rx ORACLE.json
// Set BLOOD_SRC and BLOOD_BIN as for tests/engine/check.mjs.
import assert from 'node:assert/strict';
import {quote} from '../../generator/engine/expressions.mjs';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, read, workspace, writeHost} from '../../scripts/blood.mjs';
import {compareStyles, decodeStyle} from './check.mjs';

const appName = 'clots_app';
const utf8 = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});

const uint = n => Number.isSafeInteger(n) && n >= 0;

export function nativeTrace(events, probeAX = false) {
  assert.ok(Array.isArray(events) && events[0]?.kind === 'mount', 'the first event must mount');
  const arms = events.map((event, step) => {
    let lines;
    if (step === 0) lines = ['app.start(mut t)', 'true'];
    else if (event.kind==='label') {
      assert.ok(uint(event.label));
      lines = [`native_label(mut app, mut w, catalog, ${event.label}, mut t)`];
    } else if (['click','input','change','key'].includes(event.kind)) {
      const key = event.kind === 'key';
      const type = key ? event.target.kind : event.kind === 'click' ? 'button' : 'input';
      const index = key ? event.target.index : event[type];
      assert.ok(uint(index) && ['input','button'].includes(type));
      if (key) assert.ok(['Tab','Enter'].includes(event.key));
      const code = key ? `ui.engine.HOST_KEY_${event.key.toUpperCase()}` : '0';
      const value = event.kind === 'input' ? `.Some(${quote(event.value)})` : '.None';
      lines = [`native_control(mut app, mut w, catalog, ${type}s[${index}], ${code}, ${value}, mut t)`];
    } else if (event.kind === 'reply' && typeof event.ok === 'boolean') {
      assert.ok(uint(event.request) && event.request !== 0, `invalid request id at step ${step}`);
      const error = event.ok || event.transport === false ? '.None' : `.Some(${quote(event.error.message)})`;
      lines = [`delivery.release(mut app, ${event.request}u64, ${error}, mut t)`];
    } else throw Error(`unsupported event at step ${step}: ${event.kind}`);
    return `        ${step} => {\n${lines.map(line => `            ${line}`).join('\n')}\n        }`;
  });
  const after = events.flatMap((event, step) => (event.after ?? []).map(request => {
    assert.ok(uint(request));
    return `if step == ${step} {
        assert delivery.release(mut app, ${request}, .None, mut t)
        return true
    }`;
  }));
  const rejected = events.filter(e => e.kind === 'reply' && e.accept === false);
  return `fn native_before(id: u64) -> Option<str> {
    ${rejected.map(e=>`if id == ${e.request} { return .Some(${quote(e.error.message)}) }`).join('\n    ')}
    .None
}
fn native_after(step: u64, mut delivery: Delivery, mut app: App, mut t: clots.Tape) -> bool {
    ${after.join('\n    ')}
    false
}
fn native_steps() -> u64 { ${events.length}u64 }
fn native_probe_ax() -> bool { ${probeAX} }

fn native_step(step: u64, mut delivery: Delivery, mut app: App, mut w: clots.Loop, catalog: clots.Catalog, buttons: Vec<clots.Handle>, inputs: Vec<clots.Handle>, mut t: clots.Tape) -> bool needs { ui.WindowHost } {
    match step {
${arms.join('\n')}
        _ => false
    }
}
`;
}

function unhex(text) {
  assert.match(text, /^(?:[0-9a-f]{2})*$/u, 'malformed UTF-8 hex in native frame');
  return utf8.decode(Buffer.from(text, 'hex'));
}

function addLeaf(frame, text) {
  if (text.trim()) frame.leaves.push(text);
}

export function nativeFrames(stdout) {
  const blocks = stdout.split('\n\n');
  assert.equal(blocks.pop(), '', 'missing native frame terminator');
  const identities = new Map();
  return blocks.map((block, i) => {
    const [head, ...rows] = block.split('\n');
    assert.equal(head, `frame ${i}`, 'unexpected native frame header');
    const frame = {rows:[], names:[], nodes:[], focus:null, leaves: [], buttons: [], inputs: [], pending: []};
    for (const row of rows) {
      let m;
      if ((m = /^F (button|input) (\d+)$/u.exec(row))) frame.focus = {kind:m[1], index:Number(m[2])};
      else if ((m = /^G ((?:[0-9a-f]{4})*)$/u.exec(row))) {
        const units = m[1].match(/.{4}/g) ?? [];
        (frame.logs ??= []).push(units.map(unit => String.fromCharCode(parseInt(unit,16))).join(''));
      }
      else if ((m = /^L (\d+:\d+)$/u.exec(row))) frame.rows.push(m[1]);
      else if ((m = /^D ([01])$/u.exec(row))) frame.dark = m[1] === '1';
      else if (/^S (?:row|col) /u.test(row)) (frame.styles ??= []).push(decodeStyle(row.slice(2).split(' ')));
      else if ((m = /^X (\d+) (\d+) (\d+) ([a-f0-9]+) ([a-f0-9]*)$/u.exec(row))) {
        const name = unhex(m[4]);
        (frame.axNodes ??= []).push([Number(m[1]), name]);
        (frame.axFlags ??= []).push([name, Number(m[2])]);
        (frame.axParents ??= []).push([name, Number(m[3]), unhex(m[5])]);
      }
      else if ((m = /^A (\d+:\d+) (.*)$/u.exec(row))) {
        if (!identities.has(m[1])) identities.set(m[1],identities.size + 1);
        frame.nodes.push(identities.get(m[1]));
        frame.names.push(m[2] === '-' ? null : unhex(m[2]));
      } else if ((m = /^S (\d+) (\d+)$/u.exec(row))) frame.selection = [+m[1],+m[2]].sort((a,b)=>a-b);
      else if ((m = /^T (.*)$/u.exec(row))) addLeaf(frame, unhex(m[1]));
      else if ((m = /^B ([01]) (.*)$/u.exec(row))) {
        const text = unhex(m[2]);
        frame.buttons.push({text, disabled: m[1] === '1'});
        addLeaf(frame, text);
      } else if ((m = /^I ([01]) (.*)$/u.exec(row))) {
        frame.inputs.push({kind: 'field', disabled: m[1] === '1', value: unhex(m[2])});
      } else if ((m = /^C ([01]) ([01])$/u.exec(row))) {
        frame.inputs.push({kind: 'checkbox', disabled: m[1] === '1', checked: m[2] === '1'});
      } else if ((m = /^R ([1-9]\d*) (.*)$/u.exec(row))) {
        const id = Number(m[1]);
        assert.ok(uint(id), 'native request ID is not a safe integer');
        frame.pending.push({id, method: unhex(m[2])});
      } else throw Error(`invalid native frame ${i} row: ${JSON.stringify(row)}`);
    }
    return frame;
  });
}

function expectedFrame(frame) {
  assert.ok(Array.isArray(frame.nativeLeaves), 'regenerate the Solid trace with nativeLeaves');
  return {
    focus: frame.focus,
    leaves: frame.nativeLeaves,
    buttons: frame.buttons.map(({text, disabled}) => {
      assert.equal(typeof text, 'string', 'regenerate the Solid trace with raw button text');
      return {text, disabled};
    }),
    inputs: frame.inputs.map(({type, disabled, value, checked}) =>
      type === 'checkbox' ? {kind: 'checkbox', disabled, checked} : {kind: 'field', disabled, value}),
    pending: frame.pending.map(({request: id, method}) => ({id, method})),
  };
}

export function buildNative({code,hosts}, events, entry, out, probeAX = false) {
  const trace = nativeTrace(events, probeAX);
  checkSetup();
  workspace(out);
  const app = join(out, 'apps', appName), binary = join(out, 'native-parity');
  mkdirSync(app);
  writeHost(app, entry, hosts);
  writeFileSync(join(app, 'package.blood'), packageFile(appName, hosts.length > 0));
  const delivery = read(join(import.meta.dirname, hosts.length ? 'native-host.blood' : 'native-plain.blood')).replace(/^namespace clots_app/, '');
  writeFileSync(join(app, 'generated.blood'), `${code}\n${delivery}\n${trace}`);
  copyFileSync(join(import.meta.dirname, 'native-main.blood'), join(app, 'main.blood'));
  copyFileSync(join(import.meta.dirname, 'presentation.blood'), join(app, 'presentation.blood'));
  build(out, appName, binary);
  return binary;
}

export function runNative(binary, args = []) {
  // Each replay (and palette probe) opens a fresh real host with an isolated
  // notebook. Never let one mode see the other mode's writes or the user's.
  const home = mkdtempSync(join(dirname(binary), 'home-'));
  try {
    const run = spawnSync(binary, args, {cwd:home, env:{...process.env, HOME:home}, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
    if (run.error) throw run.error;
    return run;
  } finally {
    rmSync(home, {recursive: true, force: true});
  }
}

export function compareReplay(binary, suite, entry, mode) {
    const label = [basename(entry), mode].filter(Boolean).join(' ');
    const {events, frames} = suite;
    assert.equal(frames.length, events.length);
    const expected = frames.map(expectedFrame);
    const run = runNative(binary, mode ? [mode] : []);
    const startedFrame = [...run.stdout.matchAll(/^frame (\d+)$/gm)].at(-1)?.[1];
    // Report the first published mismatch even if it also causes a later
    // positional click to fail. The aborted frame itself is not comparable.
    const end = run.stdout.lastIndexOf('\n\n');
    const completed = end === -1 ? '' : run.stdout.slice(0, end + 2);
    const actual = nativeFrames(run.status === 0 ? run.stdout : completed);
    assert.ok(actual.length <= expected.length, `${label}: too many native frames`);
    for (const [i, frame] of actual.entries()) {
      const context = `${label} frame ${i} (recorded step ${frames[i].recordedStep ?? '?'}, ${events[i].kind})`;
      const {axNames, axNodes} = frames[i];
      if (axNames) {
        const byName = (a, b) => a[1].localeCompare(b[1]);
        const named = (frame.axNodes ?? []).filter(([role, name], index) =>
          axNames.includes(name) && !(role === 6 && frame.axParents[index][2] === name));
        assert.deepEqual(named.sort(byName), axNodes.toSorted(byName),
          `${context}: AX roles and visibility`);
      }
      if (frames[i].axControls) assert.deepEqual(frame.names.map(name => name !== null), frames[i].axControls,
        `${context}: control presence in AX tree`);
      if (frames[i].axFieldNames) assert.deepEqual(frame.names.slice(frame.buttons.length), frames[i].axFieldNames,
        `${context}: AX field names`);
      if (frames[i].axParents) {
        const parents = frames[i].axParents;
        assert.deepEqual(parents.map(([name]) => frame.axParents?.find(p => p[0] === name)), parents,
          `${context}: AX parent roles and names`);
      }
      for (const {name, nativeSelected} of frames[i].pressed ?? []) {
        const flags = frame.axFlags?.find(a => a[0] === name)?.[1];
        assert.equal(typeof flags, 'number', `${context}: ${name} missing native AX flags`);
        assert.equal(Boolean(flags & 4), nativeSelected, `${context}: ${name} native selected bit`);
      }
      if (frames[i].nodes) assert.deepEqual(frame.nodes,frames[i].nodes,`${context}: retained control identity`);
      if (frames[i].logs) assert.deepEqual(frame.logs ?? [], frames[i].logs, `${context}: ordered log messages`);
      const controls = frames[i].buttons.concat(frames[i].inputs);
      if (controls.some(c=>c.accessibleName != null)) {
        assert.deepEqual(frame.names, controls.map(c=>c.accessibleName), `${context}: AX names`);
      }
      for (const channel of ['leaves', 'buttons', 'inputs', 'pending', ...(expected[i].focus === undefined ? [] : ['focus'])]) {
        assert.deepEqual(frame[channel], expected[i][channel], `${context}: ${channel}`);
      }
      if (mode) {
        assert.equal(frames[i].dark, mode === 'dark', `${context}: Solid palette`);
        assert.equal(frame.dark, frames[i].dark, `${context}: published theme`);
        compareStyles(frame.styles ?? [], frames[i].styles, context);
      }
    }
    assert.equal(run.status, 0, `${label}: exit ${run.status ?? run.signal} at frame ${startedFrame ?? '?'}\n${run.stderr}`);
    assert.equal(actual.length, expected.length, `${label}: native frame count`);
    return actual;
}

export function compareNative(program, suite, entry) {
  const out = mkdtempSync(join(tmpdir(), 'clots-native-'));
  try {
    return compareReplay(buildNative(program, suite.events, entry, out, suite.frames.some(f => f.axNames)), suite, entry);
  } finally {
    rmSync(out, {recursive: true, force: true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [entry, oracleFile, mode, ...extra] = process.argv.slice(2);
  assert.ok(entry && oracleFile && !extra.length && (!mode || ['--before-input','m3','m4'].includes(mode)), 'usage: native.mjs ENTRY.rx ORACLE.json [--before-input|m3|m4]');
  const oracle = JSON.parse(read(oracleFile));
  const suite = oracle.suites?.find(suite => suite.milestone === (mode === '--before-input' ? 'm4' : mode ?? 'm2')) ?? oracle;
  if (mode === '--before-input') {
    const end = suite.events.findIndex(event => !['mount','reply','click'].includes(event.kind));
    assert.ok(end > 0 && suite.events.slice(0,end).some(e => e.kind === 'reply' && !e.ok));
    suite.events.length = suite.frames.length = end;
  }
  checkSetup();
  const program = await generate(entry);
  const label = basename(entry);
  const frames = compareNative(program, suite, entry);
  if (suite.acceptedDifferences) console.log(`${label}: ${frames.length} native AX frames checked, ${suite.acceptedDifferences.length} accepted differences recorded`);
  else console.log(`${label}: ${frames.length} frames match Solid ${suite.milestone} (leaves, controls, pending requests)`);
}
