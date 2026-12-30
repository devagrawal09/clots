import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {createFake,fixture as f} from './fake-opencode.mjs';
const binary=resolve(process.argv[2]);
const order=process.argv[3]??'ack-first';
assert.ok(['ack-first','connect-first'].includes(order));
const p1=[
 {session:'A',text:'O1-A-lost',outcome:'drop',inbox:'o1-a-lost'},
 {session:'B',text:'O1-B-good',outcome:'ack',inbox:'o1-b-good'},
 {session:'B',text:'O1-B-lost',outcome:'drop',inbox:'o1-b-lost'}
],p2=[
 {session:'A',text:'O2-A-held',outcome:'ack',inbox:'o2-a-held'},
 {session:'B',text:'O2-B-draft',outcome:'ack',inbox:'o2-b-held'}
];
const labels=['A_READY','A_SENT','A_LOST','B_AFTER_A','B_GOOD_SENT','B_GOOD_ACK','A_STILL_BLOCKED',
'B_LOST_SENT','B_LOST','TWO_UNCERTAIN','O2_A_READY','O2_A_SENT','O2_B_DURING_ACK','O2_B_AFTER_ACK','O2_A_ACKED',
'O2_B_SENT','O1_CONNECT_DURING_ACK','O1_ORDER_BARRIER','O1_A_AFTER_OLD_ACK','O1_A_CLEARED','O1_B_STILL_BLOCKED','O2_B_OLD_ACK_UNCERTAIN','O2_B_CLEARED'];
let o1,o2,child,exit,rl,deadline,terminal=false,cursor=0,failure;
const native=[],stderr=[];
const posts=(fake)=>fake.journal.filter(r=>r.kind==='request'&&r.method==='POST').map(r=>[r.path,r.body]);
function prefix(fake,plan,n){
 assert.deepEqual(fake.errors,[]);
 assert.deepEqual(posts(fake),plan.slice(0,n).map(p=>['/api/session/'+p.session+'/prompt',{text:p.text}]));
 for(const r of fake.journal.filter(r=>r.kind==='request'&&r.path==='/api/session'))assert.equal(r.query,'?limit=50&order=desc&archived=false');
}
function totals(n1,n2){prefix(o1,p1,n1);prefix(o2,p2,n2)}
async function outcome(fake,plan,idx){
 const p=plan[idx];
 const accepted=await fake.waitFor(r=>r.kind==='prompt-accepted'&&r.inboxID===p.inbox,'server accepted '+p.inbox);
 assert.equal(accepted.session,p.session);
 assert.ok(fake.history(p.session).some(m=>m.id===p.inbox&&m.text===p.text));
 await fake.waitFor(r=>r.request===accepted.request&&(p.outcome==='drop'?r.kind==='lost-ack':r.kind==='response'&&r.status===200),'wire terminal '+p.inbox);
}
const gate=(fake,label)=>fake.waitFor(r=>r.kind==='gate-enter'&&r.gate===label,label);
async function step(label){
 switch(label){
 case 'A_READY':totals(0,0);return;
 case 'A_SENT':await outcome(o1,p1,0);totals(1,0);return;
 case 'A_LOST':case 'B_AFTER_A':totals(1,0);return;
 case 'B_GOOD_SENT':await outcome(o1,p1,1);totals(2,0);return;
 case 'B_GOOD_ACK':case 'A_STILL_BLOCKED':totals(2,0);return;
 case 'B_LOST_SENT':await outcome(o1,p1,2);totals(3,0);return;
 case 'B_LOST':case 'TWO_UNCERTAIN':totals(3,0);return;
 case 'O2_A_READY':
   totals(3,0);assert.ok(o2.streamOpen(1));o2.arm('hold-A','POST','/api/session/A/prompt');return;
 case 'O2_A_SENT':
   await gate(o2,'hold-A');assert.ok(o2.held('hold-A'));
   assert.ok(o2.history('A').some(m=>m.id==='o2-a-held'));totals(3,1);return;
 case 'O2_B_DURING_ACK':
   assert.ok(o2.held('hold-A'));totals(3,1);
   // No requirement that a queued ordinary B history RPC has started
   // while the finite worker is still occupied by A. Release now.
   o2.release('hold-A');return;
 case 'O2_B_AFTER_ACK':await outcome(o2,p2,0);totals(3,1);return;
 case 'O2_A_ACKED':totals(3,1);o2.arm('hold-B','POST','/api/session/B/prompt');return;
 case 'O2_B_SENT':
   await gate(o2,'hold-B');assert.ok(o2.held('hold-B'));
   assert.ok(o2.history('B').some(m=>m.id==='o2-b-held'));totals(3,2);
   o1.arm('hold-first-item','SSE_AFTER_HEADERS','/api/event');return;
 case 'O1_CONNECT_DURING_ACK':
   await o1.waitFor(r=>r.kind==='stream-open'&&r.stream===2,'new real origin1 SSE while origin2 ACK held');
   await gate(o1,'hold-first-item');
   assert.ok(o1.streamOpen(2)&&o1.held('hold-first-item')&&o2.held('hold-B'));totals(3,2);
   if(order==='ack-first')o2.release('hold-B');else o1.release('hold-first-item');return;
 case 'O1_ORDER_BARRIER':
   totals(3,2);
   if(order==='ack-first'){
     await outcome(o2,p2,1);assert.ok(o1.held('hold-first-item'));o1.release('hold-first-item');
   }else{
     assert.ok(o2.held('hold-B')&&!o1.held('hold-first-item'));o2.release('hold-B');
   }
   return;
 case 'O1_A_AFTER_OLD_ACK':
   await outcome(o2,p2,1);totals(3,2);return;
 case 'O1_A_CLEARED':case 'O1_B_STILL_BLOCKED':case 'O2_B_OLD_ACK_UNCERTAIN':case 'O2_B_CLEARED':
   totals(3,2);return;
 default:throw Error('unexpected checkpoint '+label);
 }
}
try{
 o1=await createFake({scenario:'uncertainty',promptPlan:p1,gateMs:8000});
 o2=await createFake({scenario:'uncertainty',promptPlan:p2,gateMs:8000});
 assert.notEqual(o1.base,o2.base);
 for(const [fake,origin] of [[o1,'O1'],[o2,'O2']])for(const id of ['A','B'])fake.setHistory(id,[f.user(origin+'-'+id+'-initial',origin+' '+id+' original')]);
 child=spawn(binary,[o1.base,o2.base,order],{stdio:['pipe','pipe','pipe'],env:{...process.env,HOME:'/nonexistent/clots-synthetic-home'}});
 exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}))});
 child.stdin.on('error',error=>{failure=error;child.kill('SIGKILL')});
 child.stderr.on('data',buf=>stderr.push(buf.toString('utf8')));
 rl=createInterface({input:child.stdout,crlfDelay:Infinity});
 deadline=setTimeout(()=>{failure=Error('global uncertainty deadline');child.kill('SIGKILL')},90000);
 for await(const line of rl){
   native.push(line);
   if(line==='NATIVE_OPENCODE_UNCERTAINTY_OK')terminal=true;
   const m=/^CHECKPOINT ([A-Z0-9_]+)$/.exec(line);if(!m)continue;
   assert.equal(m[1],labels[cursor++],'checkpoint order');
   o1.log('native-checkpoint',{label:m[1]});o2.log('native-checkpoint',{label:m[1]});
   await step(m[1]);assert.ok(child.stdin.writable);child.stdin.write('1');
 }
 const status=await exit;if(failure)throw failure;
 assert.deepEqual(status,{code:0,signal:null});assert.equal(cursor,labels.length);assert.ok(terminal);
 totals(3,2);
 await o1.waitFor(r=>r.kind==='stream-close'&&r.stream===2,'real O1 second socket closed');
 await o2.waitFor(r=>r.kind==='stream-close'&&r.stream===2,'real O2 second socket closed');
 console.log(JSON.stringify({result:'PASS',order,status,checkpoints:cursor,native,stderr,origin1:o1.journal,origin2:o2.journal}));
}catch(error){
 console.log(JSON.stringify({result:'FAIL_OR_INCOMPLETE',order,error:String(error.message??error),checkpoint:cursor,
 native,stderr,origin1:o1?.journal,origin2:o2?.journal,errors:[o1?.errors,o2?.errors]}));
 child?.kill('SIGKILL');throw error;
}finally{
 clearTimeout(deadline);child?.stdin.destroy();rl?.close();
 await Promise.all([o1?.close(),o2?.close()]);await exit?.catch(()=>{});
}
