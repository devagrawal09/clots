import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
import './admission.mjs';
const {code,hosts,streams}=await generate(join(import.meta.dirname,'app.rx'));
assert.deepEqual(hosts,[]);assert.equal(streams,undefined);
console.log('PASS checked Kanban source, no host or stream',code.length,createHash('sha256').update(code).digest('hex'));
const dragMarkers=['drag: .Source','drag: .Target','event.kind is .Drop','projection.drop_payload(records,event)'];
if(process.argv.includes('--red')){
 for(const marker of dragMarkers)assert.ok(!code.includes(marker),marker);
 console.log('PASS historical Kanban has no authored native drag surfaces (not drag support)');
}else{
 for(const marker of dragMarkers)assert.ok(code.includes(marker),marker);
 console.log('PASS actual checked Kanban drag surface source');
}
if(!process.argv.includes('--source-only')&&!process.argv.includes('--red')){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-native-kanban-'));
 try{
  workspace(out);
  const app=join(out,'apps/clots_app'),binary=join(out,'kanban');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),code);
  copyFileSync(join(import.meta.dirname,'check.blood'),join(app,'main.blood'));
  build(out,'clots_app',binary);
  const r=spawnSync(binary,[],{stdio:'inherit',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,0);
  console.log('PASS actual native Kanban: keyed local owner retain/rebuild, controlled title, Tab/Enter, pointer same-target and cross-target refusal, native drag workflow');
 }finally{rmSync(out,{recursive:true,force:true})}
}
