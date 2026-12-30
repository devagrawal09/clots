import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,workspace} from '../../scripts/blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from '../../scripts/stream-build.mjs';
const arms=['correct','absent','missing','wrong','partial-origin','partial-password','empty','malformed-origin','cross-origin','redirect'];
const extras=['correct-1024','oversize-1025','alias-origin','empty-origin','correct-post-reconnect'];
const mode=process.argv[2]??'all';assert.ok([...arms,...extras,'all','extras','--source-only','mutant-finite','mutant-stream'].includes(mode));
const mutant=mode.startsWith('mutant-');
const entry=join(import.meta.dirname,'app.rx');
const proof=['proof-loopback.blood','proof-auth.blood'].map(f=>readFileSync(join(import.meta.dirname,f),'utf8').replace(/^namespace clots_app\n/,'')).join('\n');
const generated=await generateStreamApp(entry,{network:true});
assert.deepEqual(generated.streams,[{name:'events',params:['str','f64'],item:'EventsStreamItem'}]);
const original='clots.run_window(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const replacement='opencode_auth(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const main=streamMain({network:true});assert.equal(main.split(original).length,2);
const out=mkdtempSync(join(tmpdir(),'clots-opencode-auth-'));
try{
 const app=join(out,'apps/clots_app'),binary=join(out,'opencode-auth');mkdirSync(app,{recursive:true});
 writeStreamHost(app,entry,generated);
 if(mutant){
  const file=join(app,'host.blood');
  const host=readFileSync(file,'utf8');
  const anchor=mode==='mutant-finite'?'let req=authorize(move req,base,launch)?':'let req=try {authorize(move req,base,launch)?}';
  assert.equal(host.split(anchor).length,2,'exact unique transport mutation');
  writeFileSync(file,host.replace(anchor,anchor.replace('base,launch','base,.Absent')));
 }
 console.log('PASS actual checked generation and authored Host signatures before auth replay');
 if(mode!=='--source-only'){
  checkSetup();workspace(out);
  writeFileSync(join(app,'package.blood'),streamPackageFile({network:true}));
  writeFileSync(join(app,'generated.blood'),generated.code+'\n'+proof);
  writeFileSync(join(app,'main.blood'),main.replace(original,replacement));
  build(out,'clots_app',binary);
  if(mutant){
   // The child emits only the already-sanitized structured receipt. Demand
   // the actual missing-header/401 on the altered transport, and success on
   // its unaffected peer. Compilation failure, timeout or generic trap alone
   // are not mutation evidence.
   const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-auth.mjs'),binary,'correct'],{cwd:out,encoding:'utf8',timeout:75000});
   assert.ifError(r.error);assert.equal(r.signal,null);assert.equal(r.status,1);
   const receipt=JSON.parse(r.stdout.trim());
   assert.equal(receipt.result,'FAIL_OR_INCOMPLETE');assert.equal(receipt.secretFree,true);
   assert.deepEqual(receipt.terminal,{code:101,signal:null});
   assert.deepEqual(receipt.second,[]);assert.deepEqual(receipt.invalid,[0,0]);
   const list=receipt.first.find(x=>x.kind==='request'&&x.endpoint==='list');
   const event=receipt.first.find(x=>x.kind==='request'&&x.endpoint==='event');
   assert.ok(list&&event,'both finite and event requests observed');
   const res=id=>receipt.first.find(x=>x.kind==='response'&&x.request===id)?.status;
   const finite=mode==='mutant-finite';
   assert.equal(list.present,!finite);assert.equal(list.matches,!finite);
   assert.equal(event.present,finite);assert.equal(event.matches,finite);
   assert.equal(res(list.request),finite?401:200);assert.equal(res(event.request),finite?200:401);
   assert.equal(receipt.finite,!finite);assert.equal(receipt.native,false);assert.equal(receipt.done,false);
   console.log(JSON.stringify(receipt));console.log('PASS actual independent missing-header fault',mode);
  }else{
  const failures=[];
  for(const arm of mode==='all'?arms:mode==='extras'?extras:[mode]){
   const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-auth.mjs'),binary,arm],{cwd:out,stdio:'inherit',timeout:75000});
   if(r.error||r.status!==0)failures.push({arm,status:r.status});
  }
  assert.deepEqual(failures,[]);
  }
 }
} finally {rmSync(out,{recursive:true,force:true})}
