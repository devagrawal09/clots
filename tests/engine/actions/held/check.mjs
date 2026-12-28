// With CHROMIUM, BLOOD_SRC and BLOOD_BIN set:
// node --conditions=browser tests/engine/actions/held/check.mjs [case]
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {compareNative} from '../../native.mjs';
import {generate} from '../../../../scripts/blood.mjs';
import {record, scenarios} from './record.mjs';

const [selected, ...extra] = process.argv.slice(2);
assert.ok(!extra.length && (!selected || Object.hasOwn(scenarios, selected)),
  `choose ${Object.keys(scenarios).join(', ')}`);
for (const name of selected ? [selected] : Object.keys(scenarios)) {
  const suite = await record(name);
  const entry = join(import.meta.dirname, `${name}.rx`);
  const frames = compareNative(await generate(entry), suite, entry);
  console.log(`${name}: ${frames.length} frames match Chromium / Solid 2.0.6`);
}
