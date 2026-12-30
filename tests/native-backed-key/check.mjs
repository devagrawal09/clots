import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
const mode=process.argv[2]??'all';
const cases=['same-parent','key-change','cross-parent','duplicate','scalar','missing'];
assert.ok(['all','--source-only',...cases].includes(mode));
const {code,hosts,streams}=await generate(join(import.meta.dirname,'app.rx'));
assert.deepEqual(hosts,[]);assert.equal(streams,undefined);
console.log('PASS actual checked backed row source',code.length,createHash('sha256').update(code).digest('hex'));
if(mode!=='--source-only'){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-backed-key-'));
 try{
  workspace(out);
  const app=join(out,'apps/clots_app'),binary=join(out,'backed-key');
  mkdirSync(app);writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),code);
  copyFileSync(join(import.meta.dirname,'main.blood'),join(app,'main.blood'));
  build(out,'clots_app',binary);
  const failures=[];
  for(const name of mode==='all'?cases:[mode]){
   const r=spawnSync(binary,[name],{stdio:'inherit',timeout:30000});
   console.log(name,'exit',r.status,r.signal??'');
   if(r.error||r.status!==0)failures.push({name,status:r.status,error:r.error?.message});
  }
  assert.deepEqual(failures,[]);
 }finally{rmSync(out,{recursive:true,force:true})}
}
