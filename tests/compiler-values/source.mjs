import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {generate,plan} from '../../scripts/blood.mjs';
import {fixture,rows} from './fixtures.mjs';
import {operations} from '../../frontend/reader/operations.ts';
const names=new Set(rows.map(r=>r.name));
const admitted=operations.filter(o=>!o.refusal);
// Coverage ledger only; semantic expectations are independently authored.
assert.deepEqual(admitted.filter(o=>!names.has(o.id)).map(o=>o.id),[]);
console.log(admitted.length,'admitted inventory entries explicitly named');
const out=mkdtempSync(join(tmpdir(),'clots-native-values-source-'));
try {
  const hashes=[];
  for(const mutant of [false,true]) {
    const entry=join(out,'values.rx');
    writeFileSync(entry,fixture({mutant}));
    const checked=await plan(entry);
    const {code,hosts}=await generate(entry);
    assert.equal(hosts.length,0);
    assert.ok(checked && code.includes('app_catalog'));
    hashes.push(createHash('sha256').update(code).digest('hex'));
    console.log(mutant?'mutant':'original',rows.length,'rows generated',hashes.at(-1));
  }
  assert.notEqual(...hashes);
} finally {rmSync(out,{recursive:true,force:true});}
