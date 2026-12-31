import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {createFake,fixture as f} from './fake-opencode.mjs';
const fake=await createFake({scenario:'main',gateMs:12000});
const historyID='msg_tool_history',live1='msg_tool_live1',live2='msg_tool_live2';
const file={type:'file',uri:fake.base+'/must-not-fetch',mime:'application/octet-stream',name:'HIDDEN-FILE-NAME'};
const display=(a,b)=>[f.text(a),file,f.text(b)];
const done=(id,name,content)=>({type:'tool',id,name,state:{status:'completed',input:{secret:'HIDDEN-INPUT'},content,metadata:{diagnostic:'HIDDEN-METADATA'}},executed:true,time:{created:1,ran:2,completed:3},native:{opaque:'HIDDEN-NATIVE'}});
const failed=(id,name,message,partial)=>({type:'tool',id,name,state:{status:'error',input:{secret:'HIDDEN-INPUT'},error:{type:'fixture',message,response:{body:'HIDDEN-ERROR-BODY'}},content:[f.text(partial)],metadata:{diagnostic:'HIDDEN-METADATA'}},executed:true,time:{created:1,ran:2,completed:3}});
const historical=f.assistant(historyID,[f.text('Tool history ready'),
 {type:'tool',id:'HS',name:'history-stream',state:{status:'streaming',input:'HIDDEN-HISTORY-STREAM'},time:{created:1}},
 {type:'tool',id:'HR',name:'history-run',state:{status:'running',input:{secret:'HIDDEN-HISTORY-RUN'},metadata:{secret:'HIDDEN-METADATA'}},executed:true,time:{created:1,ran:2}},
 done('HC','history-complete',display('history α','history ω')),
 failed('HE','history-error','historical denial','history partial'),
 done('HF','history-file',[file]),done('HL','history-large',[f.text('z'.repeat(8193))])]);
const liveA=(id)=>({sessionID:'A',assistantMessageID:id});
const start=(sessionID,assistantMessageID)=>fake.emit('session.step.started',{sessionID,assistantMessageID,agent:'fixture',model:f.model,started:2});
const pulse=(sessionID,assistantMessageID,ordinal,text)=>{fake.emit('session.text.started',{sessionID,assistantMessageID,ordinal});fake.emit('session.text.delta',{sessionID,assistantMessageID,ordinal,delta:text});};
const toolStart=(d,id,name)=>fake.emit('session.tool.input.started',{...d,id,name});
const call=(d,id)=>fake.emit('session.tool.called',{...d,id,input:{secret:'HIDDEN-CALLED-INPUT'},executed:true,native:{opaque:'HIDDEN-NATIVE'}});
const success=(d,id,content)=>fake.emit('session.tool.success',{...d,id,content,executed:true,metadata:{secret:'HIDDEN-METADATA'},native:{opaque:'HIDDEN-NATIVE'}});
const failure=(d,id,message,partial)=>fake.emit('session.tool.failed',{...d,id,error:{type:'fixture',message,response:{body:'HIDDEN-ERROR-BODY'}},content:[f.text(partial)],executed:true,metadata:{secret:'HIDDEN-METADATA'}});
const canonical=(marker)=>[historical,f.assistant(live1,[f.text(marker),done('X','live-read',display('canonical α','canonical ω'))],true),f.assistant(live2,[failed('X','live-fail','canonical denial','canonical partial'),done('Y','live-large',[f.text('z'.repeat(8193))])],true)];
fake.setHistory('A',[historical]);fake.setHistory('B',[f.assistant(live1,[f.text('B tool ready'),done('X','B-only',[f.text('B tool result')])],true)]);
fake.setRunning('A',true);fake.setRunning('B',true);
const plan=['HEAD_READY','HISTORY_TYPED','LIVE_STREAM','LIVE_RUNNING','LIVE_SUCCESS','SECOND_STREAM','TERMINALS','STALE_DRAINED','CANONICAL','UNKNOWN_REPAIRED','B_READY','B_DRAINED'];
const reqs=()=>fake.journal.filter(x=>x.kind==='request');
const heads=id=>reqs().filter(x=>x.method==='GET'&&x.path==='/api/session/'+id+'/message');
function receipts(a,b){assert.equal(heads('A').length,a);assert.equal(heads('B').length,b);for(const q of [...heads('A'),...heads('B')]){assert.equal(q.query,'?limit=50&order=desc');assert.ok(fake.journal.some(r=>r.kind==='response'&&r.request===q.request&&r.status===200));}assert.equal(fake.countPosts(),0);assert.deepEqual(fake.errors,[]);assert.ok(reqs().every(q=>q.method==='GET'&&q.path!=='/must-not-fetch'));}
function step(l){switch(l){
 case 'HEAD_READY':receipts(1,0);assert.ok(fake.streamOpen(1));return;
 case 'HISTORY_TYPED':start('A',live1);toolStart(liveA(live1),'X','live-read');return;
 case 'LIVE_STREAM':call(liveA(live1),'X');fake.emit('session.tool.progress',{...liveA(live1),id:'X',metadata:{secret:'HIDDEN-PROGRESS'}});pulse('A',live1,0,'Live progress drained');return;
 case 'LIVE_RUNNING':success(liveA(live1),'X',display('live α','live ω'));return;
 case 'LIVE_SUCCESS':start('A',live2);toolStart(liveA(live2),'X','live-fail');return;
 case 'SECOND_STREAM':call(liveA(live2),'X');failure(liveA(live2),'X','synthetic denial','live partial');toolStart(liveA(live2),'Y','live-large');call(liveA(live2),'Y');success(liveA(live2),'Y',[f.text('z'.repeat(8193))]);return;
 case 'TERMINALS':fake.emit('session.tool.input.delta',{...liveA(live1),id:'X',delta:'STALE-DELTA'});success(liveA(live1),'X',[f.text('STALE-TERMINAL')]);success(liveA(live2),'X',[f.text('STALE-ERROR-OVERWRITE')]);success({sessionID:'B',assistantMessageID:live1},'X',[f.text('STALE-OTHER-SESSION')]);pulse('A',live1,1,'A stale events drained');return;
 case 'STALE_DRAINED':receipts(1,0);fake.setHistory('A',canonical('Canonical tool reconciliation'));return;
 case 'CANONICAL':receipts(2,0);fake.setHistory('A',canonical('Unknown tool repair'));success(liveA(live1),'missing',[f.text('STALE-UNKNOWN-TOOL')]);return;
 case 'UNKNOWN_REPAIRED':receipts(3,0);return;
 case 'B_READY':receipts(3,1);success(liveA(live1),'X',[f.text('STALE-A-ON-B')]);start('B','msg_tool_b_pulse');pulse('B','msg_tool_b_pulse',0,'B stale A event drained');return;
 case 'B_DRAINED':receipts(3,1);return;
 default:throw Error('unexpected tool checkpoint '+l);
}}
let child,exit,rl,deadline,cursor=0,terminal=false,failureError;
const native=[],stderr=[];
try{
 const env={HOME:'/nonexistent/clots-tools-synthetic-home'};for(const k of ['PATH','LD_LIBRARY_PATH','LANG','LC_ALL'])if(process.env[k]!==undefined)env[k]=process.env[k];
 child=spawn(resolve(process.argv[2]),[fake.base],{env,stdio:['pipe','pipe','pipe']});
 exit=new Promise((ok,fail)=>{child.once('error',fail);child.once('close',(code,signal)=>ok({code,signal}))});
 child.stdin.on('error',e=>{failureError=e;child.kill('SIGKILL')});child.stderr.on('data',b=>stderr.push(b.toString('utf8')));
 deadline=setTimeout(()=>{failureError=Error('global tool deadline');child.kill('SIGKILL')},60000);
 rl=createInterface({input:child.stdout,crlfDelay:Infinity});
 for await(const l of rl){native.push(l);if(l==='NATIVE_TOOLS_OK')terminal=true;const m=/^CHECKPOINT ([A-Z_]+)$/.exec(l);if(!m)continue;
  assert.equal(m[1],plan[cursor++]);fake.log('native-checkpoint',{label:m[1]});
  assert.ok(!native.some(x=>x.startsWith('NODE ')&&(/HIDDEN-|STALE-|must-not-fetch/.test(x))),'unexpected hidden/obsolete tool detail in committed records');
  step(m[1]);assert.ok(child.stdin.writable);child.stdin.write('1');
 }
 const status=await exit;if(failureError)throw failureError;
 assert.deepEqual(status,{code:0,signal:null});assert.equal(cursor,plan.length);assert.ok(terminal);
 assert.ok(native.includes('TOOL_CODEC_LIMITS_OK'));receipts(3,1);
 await fake.waitFor(r=>r.kind==='stream-close'&&r.stream===1,'actual tool stream close');
 console.log(JSON.stringify({result:'PASS',status,cursor,terminal,native,stderr,journal:fake.journal}));
}catch(e){console.log(JSON.stringify({result:'FAIL_OR_INCOMPLETE',error:String(e.message??e),cursor,terminal,native,stderr,journal:fake.journal,errors:fake.errors}));child?.kill('SIGKILL');throw e;
}finally{clearTimeout(deadline);child?.stdin.destroy();rl?.close();await fake.close();await exit?.catch(()=>{});}
