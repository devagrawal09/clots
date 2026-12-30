// All admitted examples come from the real checked RX input.
import assert from 'node:assert/strict';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
import {read} from '../../scripts/blood.mjs';
const entry=import.meta.dirname+'/app.rx';
const result=generate(readPlan(entry,read));
assert.equal(result.hosts.length,0);
assert.match(result.code,/if \w+\.tag is \.List \{ spread\(mut app\.heap, /);
const compile=body=>generate(readPlan('/synthetic/list.rx',()=>body));
assert.throws(()=>compile('export default component App(){ source xs: number[] := [2,3]; n = xs.reduce((a,b)=>a+b); <text value={str(n)} /> }'),/list.reduce requires an explicit initial value/);
assert.throws(()=>compile('export default component App(){ source xs: number[] := [2,3]; n = xs.reduce((a,b)=>a+b, true); <text value={str(n)} /> }'),/RX type mismatch/);
assert.throws(()=>compile('export default component App(){ source xs: number[] := [2,3]; n = xs.concat(xs); <text value={str(n.length)} /> }'),/list.concat.*not lowered/);
console.log('PASS checked invoice fold/flatMap; missing seed, invalid types, unrelated operation refused');
