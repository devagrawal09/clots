import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,workspace} from '../../scripts/blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from '../../scripts/stream-build.mjs';
const arms=['main','error','same-cursor','retired-selection','retired-epoch','retired-refresh','budget'];
const mode=process.argv[2]??'all';assert.ok([...arms,'all','--source-only','mutant-overlap'].includes(mode));
const mutant=mode==='mutant-overlap';
let entry=join(import.meta.dirname,'app.rx');
const proof=['proof-loopback.blood','proof-pagination.blood'].map(f=>readFileSync(join(import.meta.dirname,f),'utf8').replace(/^namespace clots_app\n/,'')).join('\n');
const out=mkdtempSync(join(tmpdir(),'clots-opencode-paging-'));
try{
 if(mutant){
  const source=join(out,'source');mkdirSync(source);
  for(const file of ['app.rx','api.d.rx','model.rx','view.rx','host.blood','host-capabilities.json'])copyFileSync(join(import.meta.dirname,file),join(source,file));
  entry=join(source,'app.rx');
  const code=readFileSync(entry,'utf8');
  const anchor='page.messages.filter(m=>!rows.some(row=>row.id==m.id)).map(m=>snapshotMessage(m))';
  assert.equal(code.split(anchor).length,2,'exact overlap-preservation mutation anchor');
  writeFileSync(entry,code.replace(anchor,'page.messages.map(m=>snapshotMessage(m))'));
 }
 const gen=await generateStreamApp(entry,{network:true});
 assert.deepEqual(gen.streams,[{name:'events',params:['str','f64'],item:'EventsStreamItem'}]);
 const original='clots.run_window(StreamWindow {app:App.new(),links,pool},app_catalog())?';
 const replacement='opencode_pagination(StreamWindow {app:App.new(),links,pool},app_catalog())?';
 const main=streamMain({network:true});assert.equal(main.split(original).length,2);
 const app=join(out,'apps/clots_app'),binary=join(out,'paging');mkdirSync(app,{recursive:true});
 writeStreamHost(app,entry,gen);
 console.log('PASS checked actual OpenCode app and Host signatures before older history verification');
 if(mode!=='--source-only'){
  checkSetup();workspace(out);
  writeFileSync(join(app,'package.blood'),streamPackageFile({network:true}));
  writeFileSync(join(app,'generated.blood'),gen.code+'\n'+proof);
  writeFileSync(join(app,'main.blood'),main.replace(original,replacement));
  build(out,'clots_app',binary);
  if(mutant){
   const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-pagination.mjs'),binary,'main'],{cwd:out,encoding:'utf8',timeout:75000,maxBuffer:8*1024*1024});
   assert.ifError(r.error);assert.equal(r.signal,null);assert.equal(r.status,1);
   const line=r.stdout.split('\n').find(l=>l.startsWith('{"mode"'));
   assert.ok(line,'actual native replay receipt');
   const receipt=JSON.parse(line);
   assert.equal(receipt.result,'FAIL_OR_INCOMPLETE');assert.equal(receipt.terminal,false);
   assert.equal(receipt.cursor,3);
   assert.ok(receipt.native.includes('CHECKPOINT LIVE_WHILE_HELD'));
   assert.ok(receipt.native.includes('PAGING_OVERLAP stale=1 current=1'),'wrong overlap must be observed');
   assert.match(receipt.error,/code: 101/);
   assert.ok(receipt.stderr.some(l=>l.includes('assertion_failed')));
   const older=receipt.journal.find(l=>l.kind==='paging-page'&&l.cursor!==null);
   assert.ok(older&&receipt.journal.some(l=>l.kind==='response'&&l.request===older.request&&l.status===200));
   assert.ok(receipt.journal.every(l=>l.kind!=='request'||l.method==='GET'));
   assert.deepEqual(receipt.errors,[]);
   console.log(line);console.log('PASS actual compiled overlap fault exposed stale duplicate alongside current row');
  }else{
  const failures=[];
  for(const arm of mode==='all'?arms:[mode]){
   const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-pagination.mjs'),binary,arm],{cwd:out,stdio:'inherit',timeout:75000});
   if(r.error||r.status!==0)failures.push({arm,status:r.status,error:r.error?.message});
  }
  assert.deepEqual(failures,[]);
  }
 }
}finally{rmSync(out,{recursive:true,force:true})}
