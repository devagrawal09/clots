import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {createFake,fixture as f} from './fake-opencode.mjs';
const binary=resolve(process.argv[2]),mode=process.argv[3]??'main';
const paths={A:'/api/session/A/message',B:'/api/session/B/message'};
const firstToken='older+page/one?x=1&y=%#',secondToken='older+page/two?x=2&y=%#';
const plans={
 main:['HEAD_READY','OLDER_HELD','LIVE_WHILE_HELD','OLDER_APPLIED','EMPTY_PAGE','LATEST_RESET'],
 error:['HEAD_READY','OLDER_ERROR','RETRY_APPLIED'],
 'same-cursor':['HEAD_READY','CURSOR_REFUSED'],
 'retired-selection':['HEAD_READY','OLDER_HELD','B_SELECTED_HELD','FRESH_DISPATCHED','FRESH_HELD','B_READY'],
 'retired-epoch':['HEAD_READY','OLDER_HELD','CONNECTING_HELD','NEW_EPOCH_COMMITTED','FRESH_DISPATCHED','FRESH_HELD','RECONNECTED_READY'],
 'retired-refresh':['HEAD_READY','OLDER_HELD','REFRESH_CLICKED','FRESH_DISPATCHED','FRESH_HELD','REFRESH_READY'],
 budget:['HEAD_READY',...Array(5).fill('BUDGET_PAGE'),'BUDGET_RESET']
};
assert.ok(Object.hasOwn(plans,mode));
let budgetSeen=0;
let pageCount=0,fake,child,exit,rl,deadline,failure,terminal=false,cursor=0;
const native=[],stderr=[];
const head=Array.from({length:50},(_,i)=>{
 const n=String(i+3).padStart(2,'0');return f.user('A-'+n,'A current '+n);
});
const old=[f.user('A-03','STALE OVERLAP'),f.user('A-02','A older 02'),f.user('A-01','A older 01')];
const response=(rows,next=null)=>({status:200,body:{data:rows,cursor:{next,previous:null}}});
function historyPaging({session,cursor:token,history}){
 if(token===null){
  // Pinned API gives an opaque next cursor for any nonempty page. On the
  // first A head the token uses reserved query characters deliberately.
  const next=history.length?(session==='A'?firstToken:'B-independent-token'):null;
  return response([...history].reverse(),next);
 }
 assert.equal(session,'A','unexpected paging target');
 assert.ok(token===firstToken||(['main','budget'].includes(mode)&&token===secondToken),'unexpected opaque cursor');
 pageCount++;
 if(mode==='budget')return response([f.user('A-budget-'+pageCount,'Budget page '+pageCount)],token===firstToken?secondToken:firstToken);
 if(mode==='error'&&pageCount===1)return {status:503,body:{}};
 if(token===secondToken)return response([]);
 // Deliberate overlap is an adversarial valid-shaped reply; no assertion
 // that stock V2 always returns overlap. Current head value must win.
 return response(old,mode==='same-cursor'?firstToken:secondToken);
}
const requests=()=>fake.journal.filter(r=>r.kind==='request');
const pages=()=>fake.journal.filter(r=>r.kind==='paging-page');
function pageRequests(){
 return requests().filter(r=>r.method==='GET'&&r.path.endsWith('/message')&&new URLSearchParams(r.query).has('cursor'));
}
function headRequests(id){return requests().filter(r=>r.method==='GET'&&r.path===paths[id]&&!new URLSearchParams(r.query).has('cursor'))}
function statusOf(id){return fake.journal.find(r=>r.kind==='response'&&r.request===id)?.status}
function tokens(){return pageRequests().map(r=>({path:r.path,token:new URLSearchParams(r.query).get('cursor')}))}
function noPosts(){assert.equal(fake.countPosts(),0);assert.deepEqual(fake.errors,[])}
function heldPage(){
 assert.ok(fake.held('older-held'));const event=fake.journal.find(r=>r.kind==='gate-enter'&&r.gate==='older-held');
 const req=pageRequests().find(r=>r.request===event.request);
 assert.ok(req);assert.equal(req.path,paths.A);assert.equal(new URLSearchParams(req.query).get('cursor'),firstToken);
 assert.equal(statusOf(req.request),undefined);
 return req;
}
async function heldFresh(){
 const g=await fake.waitFor(r=>r.kind==='gate-enter'&&r.gate==='fresh-head-held','actual fresh newest entry');
 const old=pageRequests()[0],fresh=headRequests(mode==='retired-selection'?'B':'A').find(r=>r.request===g.request);
 assert.ok(old&&fresh&&fake.held('fresh-head-held'));
 assert.equal(statusOf(old.request),200);assert.equal(statusOf(fresh.request),undefined);
 assert.ok(fake.journal.find(r=>r.kind==='response'&&r.request===old.request).order<fresh.order);
 assertPageCount(1);return fresh;
}
function assertPageCount(n){assert.equal(pageRequests().length,n)}
async function step(label){
 noPosts();
 switch(label){
 case 'HEAD_READY':{
   assert.equal(headRequests('A').length,1);assert.equal(headRequests('B').length,0);
   const p=pages().find(r=>r.session==='A'&&r.cursor===null);
   assert.equal(p.ids.length,50);assert.equal(p.next,firstToken);assert.equal(statusOf(p.request),200);
   assertPageCount(0);assert.ok(fake.streamOpen(1));
   if(['main','retired-selection','retired-epoch','retired-refresh'].includes(mode))fake.arm('older-held','GET',paths.A);
   return;
 }
 case 'OLDER_HELD':{
   await fake.waitFor(r=>r.kind==='gate-enter'&&r.gate==='older-held','actual older page entry');
   heldPage();assertPageCount(1);
   if(mode==='main'){
     const d={sessionID:'A',assistantMessageID:'A-live'};
     fake.emit('session.step.started',{...d,agent:'fixture',model:f.model,started:2});
     fake.emit('session.text.started',{...d,ordinal:0});
     fake.emit('session.text.delta',{...d,ordinal:0,delta:'Live while older held'});
   }else if(mode==='retired-epoch')fake.arm('new-first','SSE_AFTER_HEADERS','/api/event');
   return;
 }
 case 'LIVE_WHILE_HELD':
   heldPage();assertPageCount(1);assert.ok(fake.streamOpen(1));fake.release('older-held');return;
 case 'OLDER_APPLIED':{
   assertPageCount(1);const req=pageRequests()[0];assert.equal(statusOf(req.request),200);
   assert.equal(pages().find(r=>r.request===req.request).next,secondToken);
   // Fetching older must not implicitly refresh head/permission/active.
   assert.equal(headRequests('A').length,1);
   assert.equal(requests().filter(r=>r.path==='/api/session/A/permission').length,1);
   assert.equal(requests().filter(r=>r.path==='/api/session/active').length,2);
   return;
 }
 case 'EMPTY_PAGE':{
   assertPageCount(2);const req=pageRequests()[1];assert.equal(statusOf(req.request),200);
   const p=pages().find(r=>r.request===req.request);assert.deepEqual(p.ids,[]);assert.equal(p.next,null);
   fake.setHistory('A',[f.user('A-new-head','Fresh newest reload')]);return;
 }
 case 'LATEST_RESET':{
   assertPageCount(2);assert.equal(headRequests('A').length,2);
   assert.equal(statusOf(headRequests('A').at(-1).request),200);return;
 }
 case 'OLDER_ERROR':
   assertPageCount(1);assert.equal(statusOf(pageRequests()[0].request),503);return;
 case 'RETRY_APPLIED':
   assertPageCount(2);assert.equal(statusOf(pageRequests()[1].request),200);return;
 case 'CURSOR_REFUSED':{
   assertPageCount(1);const p=pages().find(r=>r.request===pageRequests()[0].request);
   assert.equal(p.next,firstToken);assert.equal(statusOf(p.request),200);return;
 }
 case 'B_SELECTED_HELD':
   heldPage();assertPageCount(1);fake.arm('fresh-head-held','GET',paths.B);fake.release('older-held');return;
 case 'B_READY':{
   assertPageCount(1);const a=pageRequests()[0],b=headRequests('B')[0];
   assert.ok(b);assert.equal(statusOf(a.request),200);assert.equal(statusOf(b.request),200);
   assert.ok(fake.journal.find(r=>r.kind==='response'&&r.request===a.request).order<b.order);
   return;
 }
 case 'CONNECTING_HELD':{
   heldPage();
   const g=await fake.waitFor(r=>r.kind==='gate-enter'&&r.gate==='new-first','new connection first semantic event held');
   assert.ok(fake.held('new-first')&&fake.streamOpen(2));
   assert.ok(fake.journal.some(r=>r.kind==='stream-open'&&r.request===g.request&&r.status===200));
   fake.release('new-first');return;
 }
 case 'NEW_EPOCH_COMMITTED':
   heldPage();assert.ok(fake.streamOpen(2));
   assert.ok(fake.journal.some(r=>r.kind==='event'&&r.stream===2&&r.event.type==='server.connected'));
   fake.setHistory('A',[f.user('A-reconnect','A fresh reconnect')]);
   fake.arm('fresh-head-held','GET',paths.A);
   fake.release('older-held');return;
 case 'REFRESH_CLICKED':
   heldPage();assertPageCount(1);
   fake.setHistory('A',[f.user('A-refresh','A fresh refresh')]);
   fake.arm('fresh-head-held','GET',paths.A);fake.release('older-held');return;
 case 'FRESH_DISPATCHED': await heldFresh();return;
 case 'FRESH_HELD': await heldFresh();fake.release('fresh-head-held');return;
 case 'BUDGET_PAGE':{
   const count=++budgetSeen;assert.ok(count<=5);assertPageCount(count);
   const req=pageRequests().at(-1),p=pages().find(r=>r.request===req.request);
   const current=count%2?firstToken:secondToken;
   assert.equal(new URLSearchParams(req.query).get('cursor'),current);
   assert.equal(statusOf(req.request),200);assert.deepEqual(p.ids,['A-budget-'+count]);
   assert.equal(p.next,current===firstToken?secondToken:firstToken);
   assert.equal(headRequests('A').length,1);
   assert.equal(requests().filter(r=>r.path==='/api/session/A/permission').length,1);
   assert.equal(requests().filter(r=>r.path==='/api/session/active').length,2);
   if(count===5)fake.setHistory('A',[f.user('A-budget-reset','A budget fresh head')]);
   return;
 }
 case 'BUDGET_RESET':
   assert.equal(budgetSeen,5);assertPageCount(5);assert.equal(headRequests('A').length,2);
   assert.equal(statusOf(headRequests('A').at(-1).request),200);return;
 case 'REFRESH_READY':
 case 'RECONNECTED_READY':{
   assertPageCount(1);const old=pageRequests()[0],fresh=headRequests('A').at(-1);
   assert.equal(headRequests('A').length,2);
   assert.equal(statusOf(old.request),200);assert.equal(statusOf(fresh.request),200);
   assert.ok(fake.journal.find(r=>r.kind==='response'&&r.request===old.request).order<fresh.order);
   return;
 }
 default:throw Error('unexpected checkpoint '+label);
 }
}

try{
 fake=await createFake({scenario:'paging',gateMs:12000,historyPaging});
 fake.setHistory('A',head);fake.setHistory('B',[f.user('B-fresh','B fresh history')]);
 if(mode==='main')fake.setRunning('A',true);
 // Do not inherit a real user's launch-auth pair or provider environment.
 const env={HOME:'/nonexistent/clots-paging-synthetic-home'};
 for(const k of ['PATH','LD_LIBRARY_PATH','LANG','LC_ALL'])if(process.env[k]!==undefined)env[k]=process.env[k];
 child=spawn(binary,[fake.base,mode],{env,stdio:['pipe','pipe','pipe']});
 exit=new Promise((ok,fail)=>{child.once('error',fail);child.once('close',(code,signal)=>ok({code,signal}))});
 child.stdin.on('error',e=>{failure=e;child.kill('SIGKILL')});
 child.stderr.on('data',b=>stderr.push(b.toString('utf8')));
 rl=createInterface({input:child.stdout,crlfDelay:Infinity});
 deadline=setTimeout(()=>{failure=Error('global pagination deadline');child.kill('SIGKILL')},60000);
 for await(const l of rl){
   native.push(l);
   if(l==='NATIVE_PAGINATION_OK')terminal=true;
   const m=/^CHECKPOINT ([A-Z_]+)$/.exec(l);if(!m)continue;
   assert.equal(m[1],plans[mode][cursor++],'checkpoint order');
   fake.log('native-checkpoint',{label:m[1]});
   await step(m[1]);assert.ok(child.stdin.writable);child.stdin.write('1');
 }
 const status=await exit;if(failure)throw failure;
 // Preserve known baseline absent-control red as an actual completed
 // initial-page witness, not a failed sleep or fabricated feature result.
 assert.deepEqual(status,{code:0,signal:null});assert.equal(cursor,plans[mode].length);assert.ok(terminal);
 noPosts();
 for(const opened of fake.journal.filter(r=>r.kind==='stream-open')){
  await fake.waitFor(r=>r.kind==='stream-close'&&r.stream===opened.stream,'actual opened stream close');
 }
 const want=mode==='budget'?[firstToken,secondToken,firstToken,secondToken,firstToken]:mode==='main'?[firstToken,secondToken]:mode==='error'?[firstToken,firstToken]:[firstToken];
 assert.deepEqual(tokens(),want.map(token=>({path:paths.A,token})));
 assert.equal(headRequests('A').length,['main','retired-epoch','retired-refresh','budget'].includes(mode)?2:1);
 assert.equal(headRequests('B').length,mode==='retired-selection'?1:0);
 console.log(JSON.stringify({mode,result:'PASS',cursor,status,terminal,native,stderr,journal:fake.journal}));
}catch(e){
 console.log(JSON.stringify({mode,result:'FAIL_OR_INCOMPLETE',error:String(e.message??e),cursor,terminal,native,stderr,journal:fake?.journal??[],errors:fake?.errors??[]}));
 child?.kill('SIGKILL');throw e;
}finally{
 clearTimeout(deadline);child?.stdin.destroy();rl?.close();
 await fake?.close();await exit?.catch(()=>{});
}
