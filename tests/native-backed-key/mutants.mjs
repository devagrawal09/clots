// Each mutant compiles the actual current generator output, changing one
// exact real path. The existing independent native oracle is not edited.
// A compile failure, arbitrary trap, timeout, or missing witness fails.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read} from '../../scripts/blood.mjs';
const mode=process.argv[2];
assert.ok(['owner','question','--source-only'].includes(mode));
function exactly(code,needle,replacement){
 assert.equal(code.split(needle).length,2,'exact single actual generated path');
 return code.replace(needle,replacement);
}
for(const kind of mode==='--source-only'?['owner','question']:[mode]){
 const question=kind==='question';
 const fixture=question?join(import.meta.dirname,'../native-backed-key-question'):import.meta.dirname;
 const entry=join(fixture,'app.rx');
 const {code,hosts}=await generate(entry);
 let broken;
 if(question){
  broken=exactly(code,'stage_backed_row(mut app.heap, app.root.child2[i2].item_source, item)','let _ = item // omit exact staged retained binding');
 }else{
  // Left lane only. Restore its old reference-based publication matching
  // without changing the key preparation, alias, fixture or other lanes.
  const needle='for row in app.root.child2 { old.push(row.id); values.push(row.identity) }\n    let positions = match_keyed_rows(app.heap, values, xs, 37)';
  const replacement='for row in app.root.child2 { old.push(row.id); values.push(row.identity) }\n    let raw_items: Vec<Value> = []\n    for row in app.root.child2 { raw_items.push(row.item) }\n    let positions = matches(app.heap, raw_items, xs)';
  broken=exactly(code,needle,replacement);
 }
 console.log('PASS exact one-path generated mutation',kind);
 if(mode==='--source-only')continue;
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-backed-key-mutant-'));
 try{
  workspace(out);
  const app=join(out,'apps/clots_app'),binary=join(out,'mutant');
  mkdirSync(app);writeHost(app,entry,hosts);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app',question));
  const proof=read(join(fixture,question?'proof.blood':'main.blood')).replace(/^namespace clots_app\n/,'');
  writeFileSync(join(app,'generated.blood'),broken+'\n'+proof);
  build(out,'clots_app',binary);
  const r=spawnSync(binary,question?[]:['same-parent'],{encoding:'utf8',timeout:30000});
  const raw=(r.stdout??'')+(r.stderr??'');
  process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
  assert.ifError(r.error);assert.equal(r.status,101);assert.equal(r.signal,null);
  if(question){
   assert.match(raw,/^pending id=\d+ input=A$/m);
   assert.doesNotMatch(raw,/^pending id=\d+ input=B$/m);
   for(const name of ['Title B','Requested B','Answer 10','Expanded'])assert.ok(raw.includes('visible '+name));
   assert.match(raw,/^owner \d+$/m);
   assert.doesNotMatch(raw,/PASS keyed standing question/);
  }else{
   const a=raw.match(/^Row A handle=\d+:\d+ owner=(\d+) expanded=true$/m);
   const newA=raw.match(/^Row A2 handle=\d+:\d+ owner=(\d+) expanded=false$/m);
   assert.ok(a&&newA,'actual original expanded row and replacement loss');
   assert.notEqual(a[1],newA[1],'actual owner changed');
   assert.match(raw,/^Row B2 handle=\d+:\d+ owner=\d+ expanded=false$/m);
   assert.doesNotMatch(raw,/PASS independent backed-key same-parent/);
  }
  console.log('PASS actual compiled mutant semantic witness',kind);
 }finally{rmSync(out,{recursive:true,force:true})}
}
