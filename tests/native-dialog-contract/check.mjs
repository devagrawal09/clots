// Native modal driver: all includes source admission and the independent
// geometry-only compatibility characterization before the authored cases.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
const mode=process.argv[2]??'all';
const primary=['primary','backdrop','grip'],retirement=['retire','retire-recreate'];
assert.ok(['all','authority-gap','--source-only',...primary,...retirement].includes(mode));
if(mode==='--source-only'||mode==='all'){
 const r=spawnSync(process.execPath,['--conditions=browser',join(import.meta.dirname,'check-source.mjs')],{stdio:'inherit',timeout:120000});
 assert.ifError(r.error);assert.equal(r.status,0);
}
if(mode!=='--source-only'){
 checkSetup();
 const failures=[];
 const groups=mode==='authority-gap'?[['authority-gap']]:mode==='all'?[['authority-gap'],primary,retirement]:[[mode]];
 for(const group of groups){
  const out=mkdtempSync(join(tmpdir(),'clots-native-modal-'));
  try{
   const raw=group[0]==='authority-gap', name=raw?'modal_checks':'clots_app';
   const app=join(out,'apps',name),binary=join(out,'modal');
   let generated;
   if(!raw){
    const gen=await generate(join(import.meta.dirname,retirement.includes(group[0])?'retirement.rx':'app.rx'));
    assert.deepEqual(gen.hosts,[]);assert.equal(gen.streams,undefined);
    generated=gen.code;
   }
   workspace(out);
   mkdirSync(app);
   writeFileSync(join(app,'package.blood'),packageFile(name));
   if(!raw)writeFileSync(join(app,'generated.blood'),generated);
   copyFileSync(join(import.meta.dirname,raw?'authority-gap.blood':'proof.blood'),join(app,'main.blood'));
   build(out,name,binary);
   for(const arm of group){
    const r=spawnSync(binary,raw?[]:[arm],{encoding:'utf8',timeout:30000});
    const log=(r.stdout??'')+(r.stderr??'');
    process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
    assert.ifError(r.error);assert.equal(r.signal,null);
    const marker=raw?/RED geometry blocks Background but current Records authority accepts it/:arm==='primary'?/PASS native dialog focus, scope, wheel, drag, Escape and retirement/:arm==='backdrop'?/PASS native modal physical backdrop and AX membership/:arm==='grip'?/PASS native modal ordinary held grip canceled/:/PASS native modal opener retirement/;
    console.log('native modal',arm,'exit',r.status);
    if(r.status!==0||!marker.test(log))failures.push(arm);
   }
  }finally{rmSync(out,{recursive:true,force:true})}
 }
 assert.deepEqual(failures,[]);
}
