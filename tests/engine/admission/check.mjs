import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readPlan} from '../../../frontend/reader/read.ts';
import {generate} from '../../../scripts/blood.mjs';
import {view, inputTypes, probes, styles} from './cases.mjs';
const plan = source => readPlan(join(import.meta.dirname,'app.rx'),()=>source);
const checks = [
  ...inputTypes.map(type=>[view(`<input type="${type}" />`),new RegExp(`input type: ${type}`)]),
  ...styles.map(style=>[view(`<div style={${style}} />`),/style.*object/]),
  [probes.nested,/button.*input/], [probes.details,/element: details/],
  [probes.empty,null],
];
const failures = [];
for (const [source,pattern] of checks) {
  try {
    if (pattern) assert.throws(()=>plan(source),pattern);
    else assert.doesNotThrow(()=>plan(source));
  } catch (error) { failures.push(`${source}: ${error.message}`); }
}
assert.deepEqual(failures,[]);
await assert.rejects(() => generate(join(import.meta.dirname,'sync-host','app.rx')),
  /synchronous imported host call: emit; use await/);
console.log(`${checks.length + 1} admission cases passed`);
