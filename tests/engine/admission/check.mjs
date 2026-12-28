import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readPlan} from '../../../frontend/reader/read.ts';
import {generate as build} from '../../../scripts/blood.mjs';
import {generate} from '../../../generator/engine/generate.mjs';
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
await assert.rejects(() => build(join(import.meta.dirname,'sync-host','app.rx')),
  /synchronous imported host call: emit; use await/);
for (const role of ['link', 'tab', 'checkbox']) {
  assert.throws(() => generate(plan(view(`<div role="${role}" />`))),
    new RegExp(`role ${role} on <div> is not in the native role vocabulary`));
}
const dynamic = `export default component Demo() {
  source choice := true
  <main><div role={choice ? "button" : "radio"} /></main>
}`;
assert.throws(() => generate(plan(dynamic)), /dynamic role on <div>/);
console.log(`${checks.length + 5} admission cases passed`);
