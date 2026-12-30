// Native proof becomes executable only after the explicitly checked
// drag/drop leaves and current-generation Drop event are implemented.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
const source=spawnSync(process.execPath,['--conditions=browser',join(import.meta.dirname,'check-source.mjs'),'enabled'],{stdio:'inherit',timeout:120000});
assert.ifError(source.error);assert.equal(source.status,0,'public source contract');
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-native-drag-'));
try{
 const {code,hosts,streams}=await generate(join(import.meta.dirname,'app.rx'));
 assert.deepEqual(hosts,[]);assert.equal(streams,undefined);
 workspace(out);
 const app=join(out,'apps/clots_app'),binary=join(out,'native-drag');
 mkdirSync(app);writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
 writeFileSync(join(app,'generated.blood'),code);
 copyFileSync(join(import.meta.dirname,'proof.blood'),join(app,'main.blood'));
 build(out,'clots_app',binary);
 const cases=['ordinary','retained','canceled','target','clip','stale','malformed','overlap'];
 const mode=process.argv[2]??'all';
 assert.ok(mode==='all'||cases.includes(mode));
 const failures=[];
 for(const arm of mode==='all'?cases:[mode]){
  const r=spawnSync(binary,[arm],{stdio:'inherit',timeout:30000});
  console.log(arm,'exit',r.status,r.signal??'');
  if(r.error||r.status!==0)failures.push({arm,status:r.status,error:r.error?.message});
 }
 assert.deepEqual(failures,[]);
}finally{rmSync(out,{recursive:true,force:true})}
