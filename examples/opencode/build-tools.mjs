import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,workspace} from '../../scripts/blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from '../../scripts/stream-build.mjs';
const mode=process.argv[2]??'all';assert.ok(['all','--source-only','mutant-terminal-preview'].includes(mode));
const mutant=mode==='mutant-terminal-preview';
const entry=join(import.meta.dirname,'app.rx');
// Use the existing actual replay helpers; add the tool-specific sentinel
// check immediately after each accepted native tape, not just checkpoints.
const shared=readFileSync(join(import.meta.dirname,'proof-loopback.blood'),'utf8').replace(/^namespace clots_app\n/,'');
const accepted='assert w.turn(c,t,limits,false) is .Ok;assert replay_find(w.r,"live new-RETIRED-SENTINEL-") is .None';
assert.equal(shared.split(accepted).length,2,'exact native turn receipt anchor');
const proof=shared.replace(accepted,accepted+';tool_clean_frame(w.r)')+'\n'+readFileSync(join(import.meta.dirname,'proof-tools.blood'),'utf8').replace(/^namespace clots_app\n/,'');
const gen=await generateStreamApp(entry,{network:true});
assert.deepEqual(gen.streams,[{name:'events',params:['str','f64'],item:'EventsStreamItem'}]);
const original='clots.run_window(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const replacement='opencode_tools(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const main=streamMain({network:true});assert.equal(main.split(original).length,2);
const out=mkdtempSync(join(tmpdir(),'clots-opencode-tools-'));
try{
 const app=join(out,'apps/clots_app'),binary=join(out,'tools');mkdirSync(app,{recursive:true});
 writeStreamHost(app,entry,gen);
 if(mutant){
   // Variant only in the generated temporary Host: retain decoding, terminal
   // status and identity, but deliberately lose the delivered success preview.
   const host=join(app,'host.blood'),code=readFileSync(host,'utf8');
   const anchor='out.kind="toolSuccess";out.state="complete";out.text=tool_content_preview(data.field("content")?,"")?';
   assert.equal(code.split(anchor).length,2,'exact terminal-preview mutation anchor');
   writeFileSync(host,code.replace(anchor,'out.kind="toolSuccess";out.state="complete";let _=tool_content_preview(data.field("content")?,"")?;out.text=""'));
 }
 console.log('PASS checked actual OpenCode app and Host signatures before tool result verification');
 if(mode!=='--source-only'){
   checkSetup();workspace(out);
   writeFileSync(join(app,'package.blood'),streamPackageFile({network:true}));
   writeFileSync(join(app,'generated.blood'),gen.code+'\n'+proof);
   writeFileSync(join(app,'main.blood'),main.replace(original,replacement));
   build(out,'clots_app',binary);
   if(mutant){
     const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-tools.mjs'),binary],{cwd:out,encoding:'utf8',timeout:75000,maxBuffer:8*1024*1024});
     assert.ifError(r.error);assert.equal(r.signal,null);assert.equal(r.status,1);
     const line=r.stdout.split('\n').find(l=>l.startsWith('{"result":"FAIL_OR_INCOMPLETE"'));
     assert.ok(line,'actual native tool replay receipt');
     const receipt=JSON.parse(line);
     assert.equal(receipt.result,'FAIL_OR_INCOMPLETE');assert.equal(receipt.terminal,false);assert.equal(receipt.cursor,4);
     assert.deepEqual(receipt.native.filter(l=>l.startsWith('CHECKPOINT ')),['CHECKPOINT HEAD_READY','CHECKPOINT HISTORY_TYPED','CHECKPOINT LIVE_STREAM','CHECKPOINT LIVE_RUNNING']);
     assert.ok(receipt.native.includes('TOOL_HISTORY_ORACLE named=true'));
     assert.ok(receipt.native.includes('TOOL_SUCCESS_ORACLE matched=false empty=true retained=true'),'actual isolated terminal preview loss on retained card');
     assert.match(receipt.error,/code: 101/);
     assert.ok(receipt.stderr.some(l=>l.includes('assertion_failed')));
     const delivered=receipt.journal.filter(l=>l.kind==='event'&&l.event.type==='session.tool.success');
     assert.equal(delivered.length,1);
     assert.equal(delivered[0].stream,1);
     assert.equal(delivered[0].event.data.sessionID,'A');
     assert.equal(delivered[0].event.data.assistantMessageID,'msg_tool_live1');
     assert.equal(delivered[0].event.data.id,'X');
     assert.deepEqual(delivered[0].event.data.content.map(c=>c.type),['text','file','text']);
     assert.equal(delivered[0].event.data.content[0].text,'live α');
     assert.equal(delivered[0].event.data.content[2].text,'live ω');
     assert.ok(receipt.journal.every(l=>l.kind!=='request'||(l.method==='GET'&&l.path!=='/must-not-fetch')));
     assert.deepEqual(receipt.errors,[]);
     console.log(line);console.log('PASS actual compiled terminal-preview fault lost only the delivered success content');
   }else{
     const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-tools.mjs'),binary],{cwd:out,stdio:'inherit',timeout:75000});
     assert.ifError(r.error);assert.equal(r.signal,null);assert.equal(r.status,0);
   }
 }
}finally{rmSync(out,{recursive:true,force:true})}
