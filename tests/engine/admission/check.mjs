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
const rejected = [
  [probes.buttonLoop, /for loop digit inside <button> label \(line \d+\)/],
  [probes.buttonIf, /if condition inside <button> label \(line \d+\)/],
  [probes.buttonChild, /<Caption> inside <button> label \(line \d+\)/],
];
for (const [source, pattern] of rejected) assert.throws(() => generate(plan(source)), error => {
  assert.doesNotMatch(error.message, /\b(?:mfor|mif|sif|el|lit|arr|rec|tpl|typedecl|stylemap|serverfn)\b/);
  assert.match(error.message, pattern);
  return true;
});
assert.doesNotThrow(() => generate(plan(probes.mixedText)));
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
const aria = {'aria-expanded': 'true', 'aria-checked': 'false', 'aria-live': 'polite',
  'aria-describedby': 'description', 'aria-labelledby': 'caption', 'aria-controls': 'details'};
for (const [name, value] of Object.entries(aria)) {
  assert.throws(() => generate(plan(view(`<button ${name}="${value}">Open</button>`))),
    new RegExp(`${name}.*state or relationship is not implemented natively`));
}
assert.throws(() => generate(plan(view('<button aria-pressed="mixed">Toggle</button>'))), /aria-pressed.*mixed is not implemented natively/);
assert.throws(() => generate(plan(view('<div aria-pressed="true">Toggle</div>'))), /aria-pressed.*only on native buttons/);
console.log(`${checks.length + rejected.length + 8 + Object.keys(aria).length} admission cases passed`);
