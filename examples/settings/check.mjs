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
console.log('PASS checked Settings source, no host or stream',code.length,createHash('sha256').update(code).digest('hex'));
if(!process.argv.includes('--source-only')){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-native-settings-'));
 try{
  workspace(out);
  const app=join(out,'apps/clots_app'),binary=join(out,'settings');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),code);
  copyFileSync(join(import.meta.dirname,'check.blood'),join(app,'main.blood'));
  build(out,'clots_app',binary);
  const r=spawnSync(binary,[],{stdio:'inherit',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,0);
  console.log('PASS actual native Settings: validated drafts, save/discard, inline choice lifetime, disabled focus and stale activation refusal');
 }finally{rmSync(out,{recursive:true,force:true})}
}
