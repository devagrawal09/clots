import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read,root} from '../../scripts/blood.mjs';
const mode=process.argv[2]??'native';
assert.ok(['--source-only','baseline','native','controls','mutant-read'].includes(mode));
const here=import.meta.dirname;
const {code,hosts}=await generate(join(here,'app.rx'));
assert.deepEqual(hosts,[]);
for(const pair of [
 ['app.root.s1','app.root.s3'],
 ['app.root.s4','app.root.s5'],
]){
 // Read-only diagnostic binding slots in the proof are tied to an exact
 // generated memo declaration. The observable law does not require a
 // particular internal read count, version, or emitter structure.
 const [input,memo]=pair;
 const start=code.indexOf('app.heap.objects['+memo+'.ref_id].memo = Callback');
 assert.ok(start>=0,memo);
 assert.ok(code.slice(start,start+200).includes('saved: ['+input+']'),memo);
}
const reference=spawnSync(process.execPath,['--experimental-strip-types',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
process.stdout.write(reference.stdout??'');process.stderr.write(reference.stderr??'');
assert.ifError(reference.error);assert.equal(reference.signal,null);assert.equal(reference.status,0);assert.match(reference.stdout,/PASS pinned RX record\/list serialization observations 14/);
if(mode!=='--source-only'){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-serialized-memo-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  const helperSource=read(join(root,'tests/native-backed-key-question/proof.blood'));
  assert.equal(helperSource.split('fn owner(').length,2);
  const helpers=helperSource.split('fn owner(')[0].replace(/^namespace clots_app\n/,'');
  const proof=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
  let generated=code;
  if(mode==='mutant-read'){
   // Keep extent tracking and formatting; remove only actual field
   // reads from the real compiled serializer, not from a test model.
   const anchor='        let key = h.objects[v.ref_id].fields[i].key\n        let item = fetch(mut h, offset(v, i), false)\n        if !list && item.tag is .Missing { continue }';
   const replacement='        let key = h.objects[v.ref_id].fields[i].key\n        let cell = h.objects[v.ref_id].fields[i]\n        let item = if v.draft { cell.next } else { cell.value }\n        if !list && item.tag is .Missing { continue }';
   assert.equal(generated.split(anchor).length,2);
   generated=generated.replace(anchor,replacement);
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
  build(out,'clots_app',binary);
  for(const arm of mode==='controls'?['controls']:['controls','nested']){
   const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});
   process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
   assert.ifError(run.error);assert.equal(run.signal,null);
   const raw=(run.stdout??'')+(run.stderr??'');
   if((mode==='baseline'||mode==='mutant-read')&&arm==='nested'){
    assert.equal(run.status,101);
    assert.match(raw,/^CHECKPOINT Nested revision=/m);
    assert.match(raw,/^SERIALIZED_MEMO_MISMATCH Nested$/m);
    assert.match(raw,/^STALE_NESTED_RECORD exact old serialized memo while scalar is fresh$/m);
    assert.doesNotMatch(raw,/PASS native serialized memo nested/);
    console.log(mode==='mutant-read'?'PASS compiled field-read deletion detected (not compile failure): extent kept, scalar fresh, serialized memo stale':'PASS prior actual semantic red (not compile failure): nested write visible, serialized memo stale');
   }else{
    assert.equal(run.status,0);assert.match(raw,new RegExp('PASS native serialized memo '+arm));
   }
  }
 }finally{rmSync(out,{recursive:true,force:true})}
}
