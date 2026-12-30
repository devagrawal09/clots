import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {createFake,fixture as f} from './fake-opencode.mjs';

const [binary,requested='all']=process.argv.slice(2);
assert.ok(binary && ['all','main','loss','invalid','picker'].includes(requested),
  'usage: node check-loopback.mjs REPLAY_BINARY [main|loss|invalid|picker|all]');
const paths={
  B:'/api/session/B/message',
  prompt:'/api/session/A/prompt',
  allow:'/api/session/A/permission/P/reply',
  reject:'/api/session/B/permission/Q/reply',
  stop:'/api/session/A/interrupt'
};
const MAIN=['LIST','A_FIRST','B_SELECTED','A_RESELECTED','A_READY','PROMPT_CLICK','PARTIAL','ACK',
'DUPLICATE','TEXT_END','TOOL_STREAM','TOOL_RUNNING','PERMISSION','ALLOW_PENDING','ALLOW_DISABLED',
'ALLOW_ACK','STOP_CLICK','STOP_ACK','A_FINAL','B_PERMISSION','REJECT_ACK','A_BACK','LIVE_AB','DISCONNECTED',
'RECONNECTED','AMBIGUOUS','NEW_LIVE','OLD_QUEUED','RETIRED_INERT'];
const LOSS=['LIST','LOSS_READY','LOSS_CLICK','LOSS_UNCERTAIN','LOSS_RECONCILED','LOSS_CLEARED'];
const INVALID=['LIST','INVALID_DISCONNECTED'];
const PICKER=['LIST','PICKER_READY','PICKER_HELD','PICKER_FAILED','PICKER_RECOVERED','PICKER_SENT'];
const byKind=(fake,kind)=>fake.journal.filter(r=>r.kind===kind);
function post(fake,path){return fake.journal.filter(r=>r.kind==='request'&&r.method==='POST'&&r.path===path)}
function assertNoExtra(fake,n){
 assert.equal(fake.countPosts(),n);assert.deepEqual(fake.errors,[]);
 for(const r of fake.journal.filter(row=>row.kind==='request'&&row.path==='/api/session'))assert.equal(r.query,'?limit=50&order=desc&archived=false','all list reads explicitly exclude archived');
}
const marker=(fake,label)=>fake.waitFor(r=>r.kind==='gate-enter'&&r.gate===label,label);
const baseData={sessionID:'A',assistantMessageID:'M'};
let lastDelta,promptRequestCount=0;
const historyCount=(fake,id)=>fake.journal.filter(r=>r.kind==='request'&&r.method==='GET'&&r.path==='/api/session/'+id+'/message').length;
async function mainStep(fake,label){
  switch(label){
    case 'LIST':
      assertNoExtra(fake,0);assert.ok(fake.streamOpen(1));fake.arm('B-old','GET',paths.B);return;
    case 'A_FIRST': {
      const one=byKind(fake,'history-page').filter(r=>r.session==='A');
      assert.equal(one.length,1);
      assert.equal(one[0].count,1);
      assert.equal(one[0].next,'fixture-A-old');
      assert.ok(byKind(fake,'response').some(r=>r.request===one[0].request&&r.status===200));
      assertNoExtra(fake,0);return;
    }
    case 'B_SELECTED':
      await marker(fake,'B-old');assert.ok(fake.held('B-old'));assertNoExtra(fake,0);return;
    case 'A_RESELECTED':
      assert.ok(fake.held('B-old'));fake.setHistory('A',[f.user('A-v2','A history v2')]);fake.release('B-old');return;
    case 'A_READY':
      assert.ok(!fake.held('B-old'));assertNoExtra(fake,0);
      assert.equal(historyCount(fake,'A'),2);assert.equal(historyCount(fake,'B'),1);
      fake.arm('prompt-ack','POST',paths.prompt);return;
    case 'PROMPT_CLICK':
      await marker(fake,'prompt-ack');assert.equal(post(fake,paths.prompt).length,1);
      assert.ok(fake.held('prompt-ack')&&fake.streamOpen(1));
      promptRequestCount=fake.requestCount();
      fake.setRunning('A',true);
      fake.emit('session.inbox.delivered',{sessionID:'A',inboxID:'inbox-1'});
      fake.emit('session.execution.started',{sessionID:'A'});
      fake.emit('session.step.started',{...baseData,agent:'fixture',model:f.model,started:2});
      fake.emit('session.text.started',{...baseData,ordinal:0});
      lastDelta=fake.emit('session.text.delta',{...baseData,ordinal:0,delta:'hé'},{split:true});return;
    case 'PARTIAL':
      // Actual native UI already showed first delta and newer typed draft.
      assert.ok(fake.held('prompt-ack')&&fake.streamOpen(1));
      assert.equal(fake.requestCount(),promptRequestCount,'no polling while prompt held and SSE delivered');
      assert.equal(byKind(fake,'response').some(r=>r.request===post(fake,paths.prompt)[0].request),false);
      fake.release('prompt-ack');return;
    case 'ACK':
      // Different payload with repeated event ID must not append; next
      // distinct live item provides a positive ordered processing witness.
      fake.emit('session.text.delta',{...baseData,ordinal:0,delta:'-DUP-SENTINEL-'},{id:lastDelta});
      fake.emit('session.text.delta',{...baseData,ordinal:0,delta:'llo'});return;
    case 'DUPLICATE':
      fake.emit('session.text.ended',{...baseData,ordinal:0,text:'Hello canonical!'});return;
    case 'TEXT_END':
      fake.emit('session.tool.input.started',{...baseData,id:'X',name:'shell'});
      fake.emit('session.tool.input.delta',{...baseData,id:'X',delta:'{'});return;
    case 'TOOL_STREAM':
      fake.emit('session.tool.input.ended',{...baseData,id:'X',text:'{}'});
      fake.emit('session.tool.called',{...baseData,id:'X',input:{command:'fixture only'},executed:true});return;
    case 'TOOL_RUNNING':
      fake.emit('session.tool.progress',{...baseData,id:'X',metadata:{status:'fixture'}});
      fake.emit('session.tool.success',{...baseData,id:'X',content:[f.text('fixture output')],executed:true});
      fake.emit('session.tool.input.delta',{...baseData,id:'X',delta:'LATE-TOOL'});
      // Completing one model step is not session execution completion.
      fake.emit('session.step.ended',{...baseData,finish:'tool-calls',cost:0,tokens:f.tokens});
      fake.addPermission(f.permission('P','A','shell','A-only-resource','Permission A P'));
      fake.addPermission(f.permission('Q','B','read','B-only-resource','Permission B Q'));
      fake.emit('permission.asked',fake.pending('A')[0]);
      fake.emit('permission.asked',fake.pending('B')[0]);return;
    case 'PERMISSION':
      assertNoExtra(fake,1);assert.equal(historyCount(fake,'A'),2);fake.arm('allow-ack','POST',paths.allow);return;
    case 'ALLOW_PENDING':
      await marker(fake,'allow-ack');assert.ok(fake.held('allow-ack'));
      assert.equal(post(fake,paths.allow).length,1);assertNoExtra(fake,2);return;
    case 'ALLOW_DISABLED':
      assert.ok(fake.held('allow-ack'));assert.equal(post(fake,paths.allow).length,1);
      fake.release('allow-ack');return;
    case 'ALLOW_ACK':
      assert.deepEqual(fake.pending('A'),[]);assert.equal(fake.pending('B').length,1);
      fake.emit('permission.replied',{sessionID:'A',requestID:'P',reply:'once'});
      fake.arm('stop-ack','POST',paths.stop);return;
    case 'STOP_CLICK':
      await marker(fake,'stop-ack');assert.ok(fake.streamOpen(1));
      assert.equal(post(fake,paths.stop).length,1);assertNoExtra(fake,3);
      fake.release('stop-ack');return;
    case 'STOP_ACK':
      assert.ok(fake.streamOpen(1));assert.ok(byKind(fake,'active-state').at(-1).active);
      fake.setHistory('A',[f.user('A-v2','A history v2'),f.user('inbox-1','first prompt'),
        f.assistant('M',[f.text('A final canonical'),f.tool('X','shell')],true)]);
      fake.setRunning('A',false);
      fake.emit('session.execution.interrupted',{sessionID:'A',reason:'user'});return;
    case 'A_FINAL':
      assertNoExtra(fake,3);assert.equal(historyCount(fake,'A'),3);return;
    case 'B_PERMISSION':
      assertNoExtra(fake,3);assert.equal(fake.pending('B').length,1);assert.equal(historyCount(fake,'B'),2);return;
    case 'REJECT_ACK':
      assertNoExtra(fake,4);assert.equal(post(fake,paths.reject).length,1);
      assert.deepEqual(fake.pending('B'),[]);
      fake.emit('permission.replied',{sessionID:'B',requestID:'Q',reply:'reject'});return;
    case 'A_BACK':
      assertNoExtra(fake,4);assert.equal(historyCount(fake,'A'),4);
      fake.setRunning('A',true);
      fake.emit('session.execution.started',{sessionID:'A'});
      fake.emit('session.step.started',{sessionID:'A',assistantMessageID:'R',agent:'fixture',model:f.model,started:3});
      fake.emit('session.text.started',{sessionID:'A',assistantMessageID:'R',ordinal:0});
      fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'R',ordinal:0,delta:'ab'});
      return;
    case 'LIVE_AB':
      assertNoExtra(fake,4);assert.ok(fake.streamOpen(1));
      fake.setHistory('A',[...fake.history('A'),f.assistant('R',[f.text('abcd')])]);
      fake.finishStream(1,{partial:true});return;
    case 'DISCONNECTED':
      await fake.waitFor(r=>r.kind==='stream-close'&&r.stream===1,'first stream close');
      assert.equal(byKind(fake,'stream-open').length,1,'unexpected auto reconnect');
      assert.equal(fake.history('A').at(-1).content[0].text,'abcd');
      fake.addPermission(f.permission('R2','A','read','R2-resource','Reconnect existing permission'));
      assertNoExtra(fake,4);return;
    case 'RECONNECTED':
      await fake.waitFor(r=>r.kind==='stream-open'&&r.stream===2,'new stream');
      assert.equal(byKind(fake,'stream-open').length,2);assertNoExtra(fake,4);assert.equal(historyCount(fake,'A'),5);
      fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'R',ordinal:0,delta:'e'});
      fake.addPermission(f.permission('R3','A','read','R3-resource','Ordered marker after ambiguous delta'));
      fake.emit('permission.asked',fake.pending('A').find(p=>p.id==='R3'));return;
    case 'AMBIGUOUS':
      assertNoExtra(fake,4);
      fake.emit('session.text.ended',{sessionID:'A',assistantMessageID:'R',ordinal:0,text:'abcde'});
      fake.emit('session.text.started',{sessionID:'A',assistantMessageID:'R',ordinal:1});
      fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'R',ordinal:1,delta:'live new'});return;
    case 'NEW_LIVE':
      assert.ok(fake.streamOpen(2));assertNoExtra(fake,4);assert.equal(historyCount(fake,'A'),5);assert.equal(historyCount(fake,'B'),2);
      fake.setHistory('A',[...fake.history('A').map(m=>m.id==='R'?f.assistant('R',[f.text('abcde'),f.text('live new')]):m),
        f.user('third-history','Fresh third history marker')]);
      fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'R',ordinal:1,delta:'-RETIRED-SENTINEL-'},{stream:2});return;
    case 'OLD_QUEUED':
      assert.ok(fake.streamOpen(2));assertNoExtra(fake,4);return;
    case 'RETIRED_INERT':
      await fake.waitFor(r=>r.kind==='stream-close'&&r.stream===2,'actual retired stream close');
      await fake.waitFor(r=>r.kind==='stream-open'&&r.stream===3,'fresh third stream');
      assert.ok(fake.streamOpen(3));assertNoExtra(fake,4);
      assert.equal(historyCount(fake,'A'),6);assert.equal(historyCount(fake,'B'),2);return;
    default:throw Error('unexpected main checkpoint '+label);
  }
}
async function lossStep(fake,label){
  switch(label){
    case 'LIST':case 'LOSS_READY':assertNoExtra(fake,0);return;
    case 'LOSS_CLICK':
      await fake.waitFor(r=>r.kind==='lost-ack','actual server accepted and dropped ACK');
      assert.equal(post(fake,paths.prompt).length,1);assert.equal(fake.history('A').at(-1).text,'lost prompt');return;
    case 'LOSS_UNCERTAIN':case 'LOSS_RECONCILED':case 'LOSS_CLEARED':
      assertNoExtra(fake,1);assert.ok(fake.streamOpen(1));return;
    default:throw Error('unexpected loss checkpoint '+label);
  }
}
async function invalidStep(fake,label){
  if(label==='LIST'){
    assertNoExtra(fake,0);
    fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'M',delta:'bad missing ordinal'});
    return;
  }
  assert.equal(label,'INVALID_DISCONNECTED');assertNoExtra(fake,0);
  await fake.waitFor(r=>r.kind==='stream-close'&&r.stream===1,'rejected known malformed event closes stream');
}
async function pickerStep(fake,label){
 switch(label){
  case 'LIST':assertNoExtra(fake,0);return;
  case 'PICKER_READY':
   assertNoExtra(fake,0);
   fake.setHistory('A',[f.user('A-picker-v2','A picker v2')]);
   fake.malformedListOnce();
   fake.arm('picker-list','GET','/api/session');
   return;
  case 'PICKER_HELD':
   await marker(fake,'picker-list');assert.ok(fake.held('picker-list'));
   assertNoExtra(fake,0);fake.release('picker-list');return;
  case 'PICKER_FAILED':
   assertNoExtra(fake,0);
   assert.equal(fake.journal.filter(r=>r.kind==='malformed-session-list').length,1);
   assert.equal(historyCount(fake,'A'),2,'fresh successful history despite refused list');
   fake.setHistory('A',[f.user('A-picker-v3','A picker v3')]);return;
  case 'PICKER_RECOVERED':
   assertNoExtra(fake,0);assert.equal(historyCount(fake,'A'),3);
   assert.ok(fake.streamOpen(3));return;
  case 'PICKER_SENT':
   assertNoExtra(fake,1);assert.equal(post(fake,paths.prompt).length,1);
   assert.equal(post(fake,paths.prompt)[0].body.text,'retained picker draft');
   return;
  default:throw Error('unexpected picker checkpoint '+label);
 }
}
async function run(scenario){
 const fake=await createFake({scenario});
 const expected=scenario==='main'?MAIN:scenario==='loss'?LOSS:scenario==='picker'?PICKER:INVALID;
 const child=spawn(resolve(binary),[fake.base,scenario],{
  stdio:['pipe','pipe','pipe'],env:{...process.env,HOME:'/nonexistent/clots-synthetic-home'}
 });
 const exit=new Promise((resolve,reject)=>{
  child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));
 });
 const native=[],stderr=[];
 let cursor=0,failure,terminal=false;
 const rl=createInterface({input:child.stdout,crlfDelay:Infinity});
 child.stderr.on('data',chunk=>stderr.push(chunk.toString('utf8')));
 const deadline=setTimeout(()=>{failure=Error('global replay deadline');child.kill('SIGKILL')},90000);
 try{
   for await(const line of rl){
     // All test inputs synthetic; preserve raw ordered native receipts.
     native.push(line);
     if(line==='NATIVE_OPENCODE_LOOPBACK_OK')terminal=true;
     const m=/^CHECKPOINT ([A-Z_]+)$/.exec(line);if(!m)continue;
     const label=m[1];assert.equal(label,expected[cursor++],'checkpoint order');
     fake.log('native-checkpoint',{label});
     await (scenario==='main'?mainStep:scenario==='loss'?lossStep:scenario==='picker'?pickerStep:invalidStep)(fake,label);
     // One byte, one acknowledged checkpoint. Never sleep to infer state.
     assert.ok(child.stdin.writable);child.stdin.write('1');
   }
   const status=await exit;if(failure)throw failure;
   assert.deepEqual(status,{code:0,signal:null});assert.equal(cursor,expected.length);assert.equal(terminal,true);
   await fake.waitFor(r=>r.kind==='stream-close'&&r.stream===(scenario==='main'||scenario==='picker'?3:1),'worker closes actual socket');
   assertNoExtra(fake,scenario==='main'?4:scenario==='loss'||scenario==='picker'?1:0);
   console.log(JSON.stringify({scenario,result:'PASS',status,native,stderr,journal:fake.journal}));
 }catch(error){
   failure=error;console.log(JSON.stringify({scenario,result:'FAIL_OR_INCOMPLETE',error:String(error.message??error),
     checkpoint:cursor,native,stderr,journal:fake.journal,serverErrors:fake.errors}));
   child.kill('SIGKILL');throw error;
 }finally{
   clearTimeout(deadline);child.stdin.destroy();rl.close();
   await fake.close();await exit.catch(()=>{});
 }
}
for(const mode of requested==='all'?['main','loss','invalid','picker']:[requested])await run(mode);
