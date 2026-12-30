import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {createFake,fixture as f} from './fake-opencode.mjs';
const binary=resolve(process.argv[2]),mode=process.argv[3]??'send';
assert.ok(['send','controls'].includes(mode));
const labels=['OLD_READY','ADDRESS_EDITED','CONNECT_CLICKED','HELD_BEFORE_ATTEMPT','HELD_AFTER_ATTEMPT','NEW_READY','NEW_ACKED'];
let old,next,child,exit,rl,deadline,terminal=false,cursor=0,failure;
const native=[],stderr=[],observed=[];
const posts=fake=>fake.journal.filter(r=>r.kind==='request'&&r.method==='POST');
const snapshot=label=>{const row={label,old:posts(old).map(r=>({request:r.request,path:r.path,body:r.body})),
 next:posts(next).map(r=>({request:r.request,path:r.path,body:r.body}))};observed.push(row);return row};
function heldWitness(){
 assert.ok(next.held('next-first'));
 assert.ok(next.streamOpen(1));
 assert.equal(next.journal.filter(r=>r.kind==='event'&&r.stream===1).length,0,'first semantic event not delivered');
}
async function step(label){
 switch(label){
 case 'OLD_READY':
   assert.equal(posts(old).length,0);assert.equal(posts(next).length,0);assert.ok(old.streamOpen(1));
   assert.equal(next.journal.filter(r=>r.kind==='request').length,0);
   next.arm('next-first','SSE_AFTER_HEADERS','/api/event');snapshot(label);return;
 case 'ADDRESS_EDITED':
   assert.equal(posts(old).length,0);assert.equal(posts(next).length,0);
   assert.equal(next.journal.filter(r=>r.kind==='request').length,0,'editing address alone cannot connect');snapshot(label);return;
 case 'CONNECT_CLICKED':{
   const g=await next.waitFor(r=>r.kind==='gate-enter'&&r.gate==='next-first','actual new first-event gate');
   const h=next.journal.find(r=>r.kind==='stream-open'&&r.request===g.request);
   assert.ok(h&&h.status===200,'actual SSE response headers, no semantic item');
   heldWitness();snapshot(label);return;
 }
 case 'HELD_BEFORE_ATTEMPT':
   heldWitness();snapshot(label);return;
 case 'HELD_AFTER_ATTEMPT':
   // Record raw old/new POSTs before release. Do not require them absent
   // here to avoid concealing baseline counterexamples. Gates close even
   // if a later native assertion fails.
   heldWitness();snapshot(label);next.release('next-first');return;
 case 'NEW_READY':
   snapshot(label);return;
 case 'NEW_ACKED':{
   const accepted=await next.waitFor(r=>r.kind==='prompt-accepted'&&r.inboxID==='new-approved','explicit new prompt accepted');
   assert.equal(accepted.session,'A');
   await next.waitFor(r=>r.kind==='response'&&r.request===accepted.request&&r.status===200,'new prompt ACK');
   assert.equal(next.history('A').at(-1).text,'only explicit new prompt');snapshot(label);return;
 }
 default:throw Error('unexpected checkpoint '+label);
 }
}
try{
 old=await createFake({scenario:'uncertainty',promptPlan:[]});
 next=await createFake({scenario:'uncertainty',gateMs:12000,
   promptPlan:[{session:'A',text:'only explicit new prompt',outcome:'ack',inbox:'new-approved'}]});
 assert.notEqual(old.base,next.base);
 old.setHistory('A',[f.user('old-A','Old selected history')]);
 next.setHistory('A',[f.user('new-A','Fresh selected origin two')]);
 if(mode==='controls'){
   old.setRunning('A',true);
   old.addPermission(f.permission('P','A','read','old-only-resource','Old permission P'));
 }
 child=spawn(binary,[old.base,next.base,mode],{stdio:['pipe','pipe','pipe'],env:{...process.env,HOME:'/nonexistent/clots-synthetic-home'}});
 exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}))});
 child.stdin.on('error',error=>{failure=error;child.kill('SIGKILL')});
 child.stderr.on('data',buf=>stderr.push(buf.toString('utf8')));
 rl=createInterface({input:child.stdout,crlfDelay:Infinity});
 deadline=setTimeout(()=>{failure=Error('global pending-origin deadline');child.kill('SIGKILL')},90000);
 for await(const line of rl){
   native.push(line);
   if(line==='NATIVE_PENDING_ORIGIN_OK')terminal=true;
   const m=/^CHECKPOINT ([A-Z_]+)$/.exec(line);if(!m)continue;
   assert.equal(m[1],labels[cursor++],'checkpoint order');
   old.log('native-checkpoint',{label:m[1]});next.log('native-checkpoint',{label:m[1]});
   await step(m[1]);assert.ok(child.stdin.writable);child.stdin.write('1');
 }
 const status=await exit;if(failure)throw failure;
 // Closed observation interval: both workers drain/close before success.
 await old.waitFor(r=>r.kind==='stream-close'&&r.stream===1,'old producer closed');
 await next.waitFor(r=>r.kind==='stream-close'&&r.stream===1,'new producer closed');
 // Check network independent of button oracle; preserve both on failure.
 assert.deepEqual(posts(old).map(r=>[r.path,r.body]),[],'old-origin POST while switching');
 assert.deepEqual(posts(next).map(r=>[r.path,r.body]),[['/api/session/A/prompt',{text:'only explicit new prompt'}]]);
 assert.ok(observed.filter(r=>r.label.startsWith('HELD')).every(r=>r.old.length===0&&r.next.length===0),'held POST contamination');
 assert.deepEqual(old.errors,[]);assert.deepEqual(next.errors,[]);
 assert.deepEqual(status,{code:0,signal:null});assert.equal(cursor,labels.length);assert.ok(terminal);
 console.log(JSON.stringify({mode,result:'PASS',status,checkpoints:cursor,observed,native,stderr,old:old.journal,next:next.journal}));
}catch(error){
 console.log(JSON.stringify({mode,result:'FAIL_OR_INCOMPLETE',error:String(error.message??error),checkpoint:cursor,
 observed,native,stderr,old:old?.journal,next:next?.journal,errors:[old?.errors,next?.errors]}));
 child?.kill('SIGKILL');throw error;
}finally{
 clearTimeout(deadline);child?.stdin.destroy();rl?.close();
 await Promise.all([old?.close(),next?.close()]);await exit?.catch(()=>{});
}
