import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read} from '../../scripts/blood.mjs';
const entry=join(import.meta.dirname,'app.rx');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts,[{name:'readAnswer',params:['str'],reply:'Result<f64, str>'}]);
console.log('PASS actual checked keyed standing input',code.length,createHash('sha256').update(code).digest('hex'));
const out=mkdtempSync(join(tmpdir(),'clots-backed-key-question-'));
try{
 const app=join(out,'apps/clots_app'),binary=join(out,'backed-key-question');
 mkdirSync(app,{recursive:true});writeHost(app,entry,hosts);
 if(!process.argv.includes('--source-only')){
  checkSetup();workspace(out);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  writeFileSync(join(app,'generated.blood'),code+'\n'+read(join(import.meta.dirname,'proof.blood')).replace(/^namespace clots_app\n/,''));
  build(out,'clots_app',binary);
  const r=spawnSync(binary,[],{stdio:'inherit',timeout:30000});
  assert.ifError(r.error);assert.equal(r.status,0);
 }
}finally{rmSync(out,{recursive:true,force:true})}
