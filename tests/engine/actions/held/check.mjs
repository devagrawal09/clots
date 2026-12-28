// With CHROMIUM, BLOOD_SRC and BLOOD_BIN set:
// node --conditions=browser tests/engine/actions/held/check.mjs [case|--drop-wait]
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {compareNative} from '../../native.mjs';
import {generate} from '../../../../scripts/blood.mjs';
import {record, scenarios} from './record.mjs';

const [selected, ...extra] = process.argv.slice(2);
const mutation = selected === '--drop-wait';
assert.ok(!extra.length && (!selected || mutation || Object.hasOwn(scenarios, selected)),
  `choose ${Object.keys(scenarios).join(', ')}, --drop-wait`);
for (const name of mutation ? ['joined-waits'] : selected ? [selected] : Object.keys(scenarios)) {
  const suite = await record(name);
  const entry = join(import.meta.dirname, `${name}.rx`);
  const program = await generate(entry);
  if (mutation) {
    // The first reply must not publish either write while its partner waits.
    const merge = 'h.changes[a].waiting += count';
    assert.equal(program.code.split(merge).length, 2);
    program.code = program.code.replace(merge, `${merge} * 0`);
    assert.throws(() => compareNative(program, suite, entry), {
      code: 'ERR_ASSERTION', message: /joined-waits.rx frame 4 .*: leaves/,
    }, 'dropping the joined wait must publish too early');
    console.log(`${name}: caught early publication with a still-pending reply`);
  } else {
    const frames = compareNative(program, suite, entry);
    console.log(`${name}: ${frames.length} frames match Chromium / Solid 2.0.6`);
  }
}
