// Deliberately omit the real consume-on-release assignment in a disposable
// copied UI package. Require actual native duplicate emitted after the
// first accepted exact A payload. No compile failure or arbitrary trap.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read} from '../../scripts/blood.mjs';
const from='let drag = input.drag\n            input.drag = .None\n            if drag is .Some(source) {';
const to='let drag = input.drag\n            // intentional test fault: omit consume-on-release\n            if drag is .Some(source) {';
function patch(value){
 assert.equal(value.split(from).length,2,'exact real release seam');
 return value.replace(from,to);
}
const source=read(join(import.meta.dirname,'../../ui/projection_input.blood'));
assert.notEqual(patch(source),source);
console.log('PASS exact one-path consume-on-release mutation source');
assert.ok(process.argv.length===2||process.argv[2]==='--source-only');
if(!process.argv.includes('--source-only')){
 checkSetup();
 const {code,hosts,streams}=await generate(join(import.meta.dirname,'app.rx'));
 assert.deepEqual(hosts,[]);assert.equal(streams,undefined);
 const out=mkdtempSync(join(tmpdir(),'clots-drag-mutant-'));
 try{
  workspace(out);
  const p=join(out,'pkg/clots/projection_input.blood');
  assert.equal(read(p),source);
  writeFileSync(p,patch(source));
  const app=join(out,'apps/clots_app'),binary=join(out,'mutant');
  mkdirSync(app);writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),code);
  copyFileSync(join(import.meta.dirname,'proof.blood'),join(app,'main.blood'));
  build(out,'clots_app',binary);
  const r=spawnSync(binary,['ordinary'],{encoding:'utf8',timeout:30000});
  process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
  const raw=(r.stdout??'')+(r.stderr??'');
  assert.ifError(r.error);assert.equal(r.status,101);assert.equal(r.signal,null);
  assert.match(raw,/^WRONG repeated Up emitted 1 Drop after first accepted exact A payload$/m);
  assert.doesNotMatch(raw,/PASS native drag contract ordinary/);
  console.log('PASS actual compiled consume-on-release mutant emitted duplicate Drop');
 }finally{rmSync(out,{recursive:true,force:true})}
}
