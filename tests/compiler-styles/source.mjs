import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {generate} from '../../scripts/blood.mjs';
import {fixture,negatives,positives} from './fixtures.mjs';
const out=mkdtempSync(join(tmpdir(),'clots-native-styles-source-'));
try {
  const entry=join(out,'fixture.rx'), hashes=[];
  for(const mutant of [false,true]) {
    writeFileSync(entry,fixture({mutant}));
    const {code,hosts}=await generate(entry);
    assert.equal(hosts.length,0);
    assert.ok(code.includes('t.present('));
    hashes.push(createHash('sha256').update(code).digest('hex'));
    console.log(mutant?'mutant':'original',hashes.at(-1));
  }
  assert.notEqual(...hashes);
  for(const [name,source] of positives) {
    writeFileSync(entry,source);
    const {code,hosts}=await generate(entry);
    assert.equal(hosts.length,0,name);
    assert.ok(code.includes('t.present('),name);
    console.log('admitted',name);
  }
  console.log(positives.length+'/'+positives.length+' positive controls admitted');
  let passed=0;
  for(const [name,source,word] of negatives) {
    writeFileSync(entry,source);
    let error;
    try {await generate(entry);} catch(e){error=e;}
    if([word].flat().every(w=>error?.message.includes(w))) {
      passed++;
      console.log('refused',name,error.message.split('\n')[0]);
    } else console.log('unexpected',name,error?.message??'ADMITTED');
  }
  console.log(passed+'/'+negatives.length+' admission refusals');
  // --report preserves unresolved observed admissions without claiming green.
  if (!process.argv.includes('--report')) assert.equal(passed,negatives.length);
} finally {rmSync(out,{recursive:true,force:true});}
