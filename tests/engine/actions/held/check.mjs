// With CHROMIUM, BLOOD_SRC and BLOOD_BIN set:
// node --conditions=browser tests/engine/actions/held/check.mjs [case|--drop-wait]
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {compareNative} from '../../native.mjs';
import {generate} from '../../../../scripts/blood.mjs';
import {record, scenarios} from './record.mjs';

const selected = process.argv.slice(2);
const all = selected[0] === '--drop-wait';
const mutation = all || selected[0] === '--drop-second-wait';
assert.ok(mutation ? selected.length === 1 : selected.every(name => Object.hasOwn(scenarios, name)),
  `choose ${Object.keys(scenarios).join(', ')}, --drop-wait or --drop-second-wait`);
for (const name of mutation ? ['joined-waits'] : selected.length ? selected : Object.keys(scenarios)) {
  const suite = await record(name);
  const entry = join(import.meta.dirname, `${name}.rx`);
  const program = await generate(entry);
  if (mutation) {
    const merge = 'h.changes[a].waiting += count';
    assert.equal(program.code.split(merge).length, 2);
    // A joining click now adopts both holds, so dropping both waits
    // publishes on that click. Lose just the second to expose the first reply.
    program.code = program.code.replace(merge, all ? `${merge} * 0`
      : `if h.changes[a].waiting == 0 { ${merge} }`);
    const frame = all ? 3 : 4, kind = all ? 'click' : 'reply';
    assert.throws(() => compareNative(program, suite, entry), error => {
      assert.equal(error.code, 'ERR_ASSERTION');
      assert.equal(error.message.split('\n')[0], `joined-waits.rx frame ${frame} (recorded step ?, ${kind}): leaves`);
      assert.deepEqual(error.expected.slice(-2), ['East: 0', 'West: 0']);
      assert.deepEqual(error.actual.slice(-2), ['East: 11', 'West: 12']);
      return true;
    }, 'dropping a joined wait must publish too early');
    console.log(`${name}: caught early publication at frame ${frame} (${kind})`);
  } else {
    const frames = compareNative(program, suite, entry);
    console.log(`${name}: ${frames.length} frames match Chromium / Solid 2.0.6`);
  }
}
