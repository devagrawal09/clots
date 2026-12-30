import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,workspace} from '../../scripts/blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from '../../scripts/stream-build.mjs';
const mode=process.argv[2]??'all';assert.ok(['send','controls','all','--source-only'].includes(mode));
const entry=join(import.meta.dirname,'app.rx');
const proof=['proof-loopback.blood','proof-pending-origin.blood'].map(f=>readFileSync(join(import.meta.dirname,f),'utf8').replace(/^namespace clots_app\n/,'')).join('\n');
const generated=await generateStreamApp(entry,{network:true});
assert.deepEqual(generated.streams,[{name:'events',params:['str','f64'],item:'EventsStreamItem'}]);
const original='clots.run_window(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const replacement='opencode_pending_origin(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const main=streamMain({network:true});assert.equal(main.split(original).length,2);
assert.match(main,/defer \{drain_stream_runtime\(pool,links,move thread\)\}/);
const out=mkdtempSync(join(tmpdir(),'clots-opencode-pending-origin-'));
try{
 const app=join(out,'apps/clots_app'),binary=join(out,'pending-origin');mkdirSync(app,{recursive:true});
 writeStreamHost(app,entry,generated);
 console.log('PASS actual checked generation and authored Host signatures before pending-origin replay');
 if(mode!=='--source-only'){
  checkSetup();workspace(out);
  writeFileSync(join(app,'package.blood'),streamPackageFile({network:true}));
  writeFileSync(join(app,'generated.blood'),generated.code+'\n'+proof);
  writeFileSync(join(app,'main.blood'),main.replace(original,replacement));
  build(out,'clots_app',binary);
  const failures=[];
  for(const arm of mode==='all'?['send','controls']:[mode]){
   const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-pending-origin.mjs'),binary,arm],{cwd:out,stdio:'inherit',timeout:120000});
   if(r.error||r.status!==0)failures.push({arm,status:r.status,error:r.error?.message});
  }
  // Baseline both red arms retained, no silent skip of second.
  assert.deepEqual(failures,[]);
 }
}finally{rmSync(out,{recursive:true,force:true})}
