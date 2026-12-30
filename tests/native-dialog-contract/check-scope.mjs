import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,packageFile,workspace} from '../../scripts/blood.mjs';
const mode=process.argv[2]??'baseline';
assert.ok(['baseline','mutation'].includes(mode));
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-modal-scope-'));
try{
 workspace(out);
 if(mode==='mutation'){
  const source=join(out,'pkg/clots/projection.blood');
  const code=readFileSync(source,'utf8');
  const anchor='if !project_live(r, target.id) || !project_modal_allows(r,target.id) { return false }';
  assert.equal(code.split(anchor).length,2);
  writeFileSync(source,code.replace(anchor,'if !project_live(r, target.id) { return false }'));
 }
 const app=join(out,'apps/modal_checks'),binary=join(out,'modal-scope');
 mkdirSync(app);
 writeFileSync(join(app,'package.blood'),packageFile('modal_checks'));
 copyFileSync(join(import.meta.dirname,'scope-validation.blood'),join(app,'main.blood'));
 build(out,'modal_checks',binary);
 const r=spawnSync(binary,[],{encoding:'utf8',timeout:30000});
 process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
 assert.ifError(r.error);assert.equal(r.signal,null);
 const log=(r.stdout??'')+(r.stderr??'');
 if(mode==='baseline'){
  assert.equal(r.status,0);
  assert.match(log,/MODAL_SCOPE current_background_admitted=false synthesized=false/);
  assert.match(log,/PASS native explicit modal atomic scope and recovery/);
 }else{
  assert.equal(r.status,101,'actual assertion trap, not build error or timeout');
  assert.match(log,/MODAL_SCOPE current_background_admitted=true synthesized=true/);
  assert.doesNotMatch(log,/PASS native explicit modal atomic scope and recovery/);
  console.log('PASS exact compiled omission of modal binding authority detected');
 }
}finally{rmSync(out,{recursive:true,force:true})}
