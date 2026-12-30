import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
const gen=await generate(join(import.meta.dirname,'ime.rx'));
assert.deepEqual(gen.hosts,[]);assert.equal(gen.streams,undefined);
if(process.argv.includes('--source-only')) console.log('PASS typed modal IME fixture source',gen.code.length);
else {
 checkSetup();const out=mkdtempSync(join(tmpdir(),'clots-modal-ime-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'modal-ime');
  const mutation=process.argv.includes('--mutation');
  if(mutation){
   const file=join(out,'pkg/clots/loop.blood');
   const code=readFileSync(file,'utf8');
   const anchor='    if w.input.modal != w.r.modal { w.editor.cancel_scope_composition() }\n';
   assert.equal(code.split(anchor).length,3);
   writeFileSync(file,code.replaceAll(anchor,''));
  }
  mkdirSync(app);writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),gen.code);
  copyFileSync(join(import.meta.dirname,'ime-proof.blood'),join(app,'main.blood'));
  build(out,'clots_app',binary);
  const failed=[];
  for(const arm of ['choice','interrupted']){
   const r=spawnSync(binary,[arm],{encoding:'utf8',timeout:30000});
   const raw=(r.stdout??'')+(r.stderr??'');
   process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
   if(mutation){
    const wrong=arm==='choice'?'Seed accepted日本':'Seed acceptedに';
    if(r.error||r.signal||r.status!==101||!raw.includes('MODAL_IME event='+arm+' emitted=1 accepted=0')||
     !raw.includes('WRONG modal IME wanted=Seed accepted model=Seed accepted local='+wrong+' shown='+wrong+' AX='+wrong)||
     raw.includes('PASS native modal IME authority '+arm)) failed.push(arm);
   } else if(r.error||r.signal||r.status!==0||!raw.includes('PASS native modal IME authority '+arm)) failed.push(arm);
   console.log('modal IME',arm,'exit',r.status,'signal',r.signal);
  }
  assert.deepEqual(failed,[]);
 }finally{rmSync(out,{recursive:true,force:true})}
}
