// Headless native differential for a mount / click / successful reply trace.
//   node --conditions=browser tests/engine/notes.mjs m2 > ORACLE.json
//   node --conditions=browser tests/engine/native.mjs ENTRY.rx ORACLE.json
// Set BLOOD_SRC and BLOOD_BIN as for tests/engine/check.mjs.
// M2 compares text, button labels, disabled/value/checked state, and
// outstanding request IDs/methods. It does not dispatch typing, focus,
// checkbox changes or submit; enabled submit bindings arrive in M3.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, read, workspace} from '../../scripts/blood.mjs';

const appName = 'clots_app';
const utf8 = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});

function bloodString(value) {
  assert.ok(value.isWellFormed(), 'host strings must contain valid Unicode');
  return `"${value.replace(/["\\$\x00-\x1f\x7f\u2028\u2029]/gu, c =>
    c === '$' ? '$$' : `\\u{${c.codePointAt(0).toString(16)}}`)}"`;
}

// Encode a host's JSON value into the declared generated App heap ABI.
// Compile data construction only; expected frames never enter the Blood build.
function encode(value, out, next) {
  const bind = expr => {
    const name = `wire_${next.id++}`;
    out.push(`let ${name} = ${expr}`);
    return name;
  };
  if (typeof value === 'boolean') return bind(`flag(${value})`);
  if (typeof value === 'number') {
    assert.ok(Number.isSafeInteger(value), 'M2 host numbers must be safe integers');
    return bind(`number(${value}i64)`);
  }
  if (typeof value === 'string') return bind(`string_value(mut app.heap, ${bloodString(value)})`);
  if (Array.isArray(value)) {
    const list = bind('allocate(mut app.heap, .List)');
    for (const item of value) {
      const encoded = encode(item, out, next);
      out.push(`put(mut app.heap, ${list}, 0, ${encoded})`);
    }
    return list;
  }
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    const record = bind('allocate(mut app.heap, .Record)');
    for (const [name, item] of Object.entries(value)) {
      const key = bind(`field_key(${bloodString(name)})`);
      out.push(`assert ${key} != 0`);
      const encoded = encode(item, out, next);
      out.push(`put(mut app.heap, ${record}, ${key}, ${encoded})`);
    }
    return record;
  }
  throw Error(`unsupported M2 host value: ${JSON.stringify(value)}`);
}

const uint = n => Number.isSafeInteger(n) && n >= 0;

export function nativeTrace(events) {
  assert.ok(Array.isArray(events) && events[0]?.kind === 'mount', 'the first event must mount');
  const arms = events.map((event, step) => {
    let lines;
    if (step === 0) lines = ['app.start(mut t)', 'true'];
    else if (event.kind === 'click') {
      assert.ok(uint(event.button), `invalid click index at step ${step}`);
      const i = `${event.button}u64`;
      lines = [`if ${i} >= buttons.len() { return false }`, `app.click(records, buttons[${i}], mut t)`];
    } else if (event.kind === 'reply' && event.ok === true) {
      assert.ok(uint(event.request) && event.request !== 0, `invalid request id at step ${step}`);
      lines = [];
      const value = encode(event.value, lines, {id: 0});
      lines.push(`app.reply(${event.request}u64, true, ${value}, mut t)`);
    } else throw Error(`unsupported M2 event at step ${step}: ${event.kind}`);
    return `        ${step} => {\n${lines.map(line => `            ${line}`).join('\n')}\n        }`;
  });
  return `fn native_steps() -> u64 { ${events.length}u64 }

fn native_step(step: u64, mut app: App, records: clots.Records, buttons: Vec<clots.Handle>, mut t: clots.Tape) -> bool {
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
  return blocks.map((block, i) => {
    const [head, ...rows] = block.split('\n');
    assert.equal(head, `frame ${i}`, 'unexpected native frame header');
    const frame = {leaves: [], buttons: [], inputs: [], pending: []};
    for (const row of rows) {
      let m;
      if ((m = /^T (.*)$/u.exec(row))) addLeaf(frame, unhex(m[1]));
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

export function compareNative(code, suite, label = 'headless native') {
  const {events, frames} = suite;
  const trace = nativeTrace(events);
  assert.equal(frames.length, events.length);
  const expected = frames.map(expectedFrame);
  checkSetup();
  const out = mkdtempSync(join(tmpdir(), 'clots-native-'));
  try {
    workspace(out);
    const app = join(out, 'apps', appName), binary = join(out, 'native-parity');
    mkdirSync(app);
    writeFileSync(join(app, 'package.blood'), packageFile(appName));
    // Blood does not expose private methods to dot lookup from another
    // file. Keep the tiny event adapter beside App.reply, in clots_app.
    writeFileSync(join(app, 'generated.blood'), `${code}\n${trace}`);
    copyFileSync(join(import.meta.dirname, 'native-main.blood'), join(app, 'main.blood'));
    build(out, appName, binary);
    const run = spawnSync(binary, [], {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
    if (run.error) throw run.error;
    const startedFrame = [...run.stdout.matchAll(/^frame (\d+)$/gm)].at(-1)?.[1];
    // Report the first published mismatch even if it also causes a later
    // positional click to fail. The aborted frame itself is not comparable.
    const end = run.stdout.lastIndexOf('\n\n');
    const completed = end === -1 ? '' : run.stdout.slice(0, end + 2);
    const actual = nativeFrames(run.status === 0 ? run.stdout : completed);
    assert.ok(actual.length <= expected.length, `${label}: too many native frames`);
    for (const [i, frame] of actual.entries()) {
      const context = `${label} frame ${i} (recorded step ${frames[i].recordedStep ?? '?'}, ${events[i].kind})`;
      for (const channel of ['leaves', 'buttons', 'inputs', 'pending']) {
        assert.deepEqual(frame[channel], expected[i][channel], `${context}: ${channel}`);
      }
    }
    assert.equal(run.status, 0, `${label}: exit ${run.status ?? run.signal} at frame ${startedFrame ?? '?'}\n${run.stderr}`);
    assert.equal(actual.length, expected.length, `${label}: native frame count`);
    return actual;
  } finally {
    rmSync(out, {recursive: true, force: true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [entry, oracleFile, ...extra] = process.argv.slice(2);
  assert.ok(entry && oracleFile && !extra.length, 'usage: native.mjs ENTRY.rx ORACLE.json');
  const oracle = JSON.parse(read(oracleFile));
  const suite = oracle.suites?.find(suite => suite.milestone === 'm2') ?? oracle;
  assert.equal(suite.milestone, 'm2', 'expected a Solid M2 suite');
  checkSetup();
  const {code} = await generate(entry);
  const label = basename(entry);
  const frames = compareNative(code, suite, label);
  console.log(`${label}: ${frames.length} frames match Solid M2 (leaves, controls, pending requests)`);
}
