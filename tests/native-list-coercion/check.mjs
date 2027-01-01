import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const mode=process.argv[2]??'native';
assert.ok(['--source-only','baseline','native','mutant-concat'].includes(mode));
const reference=JSON.parse(read(join(here,'reference-frames.json')));
for(let pass=1;pass<=2;pass++){
 const run=spawnSync(process.execPath,['--conditions=browser',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
 assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0,run.stderr);
 assert.deepEqual(JSON.parse(run.stdout),reference);
 console.log('PASS independent pinned RX reference',pass,reference.length);
}
const {code,hosts}=await generate(join(here,'app.rx'));
assert.deepEqual(hosts,[]);
console.log('PASS checked source admission',code.length);
if(mode!=='--source-only'){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-list-coercion-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  const helperSource=read(join(root,'tests/native-backed-key-question/proof.blood'));
  assert.equal(helperSource.split('fn owner(').length,2);
  const helpers=helperSource.split('fn owner(')[0].replace(/^namespace clots_app\n/,'');
  const proof=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
  let generated=code;
  if(mode==='mutant-concat'){
   // Restore exact old conversion path in the actual checked generated
   // engine, retaining every other operation and all integration events.
   const actual='        let left = js_string(mut h, a)\n        let right = js_string(mut h, b)\n        append_value(h, left, mut units)\n        append_value(h, right, mut units)';
   const prior='        append_value(h, a, mut units)\n        append_value(h, b, mut units)';
   assert.equal(generated.split(actual).length,2);
   generated=generated.replace(actual,prior);
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
  build(out,'clots_app',binary);
  const mismatches=[];
  for(let pass=1;pass<=2;pass++){
   const run=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});
   console.log('NATIVE PASS',pass);process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
   assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
   assert.match(run.stderr,/COMPLETE native list coercion observed nine checkpoints/);
   const checkpoints=run.stderr.split(/^CHECKPOINT /m).slice(1);
   assert.equal(checkpoints.length,reference.length);
   const rows=[];
   for(const [i,checkpoint] of checkpoints.entries()){
    const actual=[...checkpoint.matchAll(/^ROW (.*)$/gm)].map(m=>m[1]);
    assert.equal(actual.length,6);
    const expected=reference[i].frames.at(-1).frame.match(/^(Tags: .*?)(Suffix .*?)(Join .*?)(JSON .*?)(Length .*?)(Other .*)$/)?.slice(1);
    assert.equal(expected?.length,6);
    for(const [column,value] of actual.entries()) if(value!==expected[column]) rows.push({i,action:reference[i].action,column,actual:value,expected:expected[column]});
   }
   mismatches.push(rows);
  }
  assert.deepEqual(mismatches[0],mismatches[1]);
  console.log('MISMATCHES',JSON.stringify(mismatches[0],null,2));
  if(mode==='baseline'||mode==='mutant-concat'){
   // An actual semantic red must have witnessed every action, equal
   // repeated traces and matching unaffected join/JSON/length/state.
   assert.deepEqual(mismatches[0],JSON.parse(read(join(here,'baseline-mismatches.json'))));
   assert.ok(mismatches[0].every(m=>[0,1].includes(m.column)),'Unexpected control mismatch: inspect raw receipt, not a proven narrow red');
   console.log(mode==='mutant-concat'?'PASS compiled old coercion path reproduced exact 18 differences and all healthy controls':'OBSERVED repeatable native list coercion difference',mismatches[0].length);
  }else{assert.deepEqual(mismatches[0],[]);console.log('PASS native list coercion nine checkpoints twice');}
 }finally{rmSync(out,{recursive:true,force:true})}
}
