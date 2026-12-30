import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {createAuthFake} from './auth-fake.mjs';

const arms=['correct','absent','missing','wrong','partial-origin','partial-password','empty','malformed-origin','cross-origin','redirect','correct-1024','oversize-1025','alias-origin','empty-origin','correct-post-reconnect'];
const mode=process.argv[3];assert.ok(arms.includes(mode));
const prefix=randomBytes(24).toString('hex');
const boundary=mode==='correct-1024'?1024:mode==='oversize-1025'?1025:0;
const pass=prefix+(boundary?'x'.repeat(boundary-51):'')+':é';
if(boundary)assert.equal(Buffer.byteLength(pass),boundary);
const wrong=randomBytes(24).toString('hex')+':é';
const header=x=>'Basic '+Buffer.from('opencode:'+x,'utf8').toString('base64');
const expected=header(pass);
let first,second,child,deadline,exit;
const stdout=[],stderr=[];
let terminal=null;
let result='FAIL_OR_INCOMPLETE';
let receipt={mode};
const noDispatch=['partial-origin','partial-password','empty','malformed-origin','cross-origin','oversize-1025','alias-origin','empty-origin'].includes(mode);
const successful=['correct','absent','correct-1024','correct-post-reconnect'].includes(mode);
const postReconnect=mode==='correct-post-reconnect';
try {
 second=await createAuthFake({expected});
 first=await createAuthFake({expected,requireAuth:mode!=='absent',redirectTo:mode==='redirect'?second.base:null,allowPost:postReconnect});
 const target=mode==='cross-origin'?second.base:first.base;
 // No inherited provider credentials, custom env secret or startup args.
 const env={};
 for(const key of ['PATH','LD_LIBRARY_PATH','LANG','LC_ALL'])if(process.env[key]!==undefined)env[key]=process.env[key];
 env.HOME='/nonexistent/clots-auth-synthetic-home';
 if(!['absent','missing','partial-password'].includes(mode))env.CLOTS_OPENCODE_AUTH_ORIGIN=mode==='malformed-origin'?first.base+'/not-origin':mode==='alias-origin'?first.base.replace('127.0.0.1:','127.0.0.1:0'):mode==='empty-origin'?'':first.base;
 if(!['absent','missing','partial-origin'].includes(mode))env.CLOTS_OPENCODE_PASSWORD=mode==='empty'?'':mode==='wrong'?wrong:pass;
 child=spawn(resolve(process.argv[2]),[target,mode],{env,stdio:['ignore','pipe','pipe']});
 exit=new Promise((ok,fail)=>{child.once('error',fail);child.once('close',(code,signal)=>ok({code,signal}))});
 const collect=into=>buf=>{into.push(buf);if(into.reduce((n,b)=>n+b.length,0)>1048576)child.kill('SIGKILL')};
 child.stdout.on('data',collect(stdout));child.stderr.on('data',collect(stderr));
 deadline=setTimeout(()=>child.kill('SIGKILL'),60000);
 terminal=await exit;
 // Only an allowlisted, exact marker is copied into any receipt. Scan raw
 // native streams in memory; even failure never echoes untrusted strings.
 const output=Buffer.concat(stdout).toString('utf8'),errors=Buffer.concat(stderr).toString('utf8');
 const secretFree=[pass,wrong,prefix,pass.split(':')[0],wrong.split(':')[0],header(pass),header(wrong),header(pass).slice(6),header(wrong).slice(6)].every(s=>!output.includes(s)&&!errors.includes(s));
 const lines=output.split(/\r?\n/);
 const finite=lines.includes('FINITE completed=true success='+successful);
 const native=lines.includes(successful?'NATIVE ready=true disconnected=false':'NATIVE ready=false disconnected=true');
 const done=lines.includes('NATIVE_AUTH_OK');
 const postDone=lines.includes('POST_RECONNECT_OK');
 receipt={mode,terminal,secretFree,finite,native,done,postDone,
   first:first.journal,second:second.journal,invalid:[first.invalid,second.invalid]};
 const requests=first.journal.filter(r=>r.kind==='request');
 const responses=first.journal.filter(r=>r.kind==='response');
 const other=second.journal.filter(r=>r.kind==='request');
 assert.ok(secretFree,'redaction invariant');
 assert.deepEqual(terminal,{code:0,signal:null});
 assert.ok(finite&&native&&done,'actual adapter/UI completion markers absent');
 assert.equal(first.invalid+second.invalid,0);
 assert.equal(other.length,0,'secondary origin dispatched');
 assert.ok(requests.every(r=>r.method==='GET'||(postReconnect&&r.endpoint==='prompt'&&r.method==='POST')),'unexpected method');
 if(noDispatch)assert.equal(requests.length,0,'configuration-refusal dispatched');
 else {
   // Direct finite and actual stream attempt are independent and each
   // must reach the receiver. Wrong/missing cannot pass via quietness.
   assert.ok(requests.some(r=>r.endpoint==='event')&&requests.some(r=>r.endpoint==='list'));
   assert.equal(responses.length,requests.length);
   assert.ok(requests.every(r=>r.present===!['absent','missing'].includes(mode)));
   assert.ok(requests.every(r=>r.matches===['correct','redirect','correct-1024','correct-post-reconnect'].includes(mode)));
   const status=successful?200:mode==='redirect'?302:401;
   assert.ok(responses.every(r=>r.status===status));
   if(successful){
     for(const endpoint of ['list','active','event','history','permission'])assert.ok(requests.some(r=>r.endpoint===endpoint));
     // Wait for receiver close notification separately from child exit;
     // no timeout qualifies as evidence of actual closure.
     const deadlineAt=Date.now()+3000;
     while(first.live&&Date.now()<deadlineAt)await new Promise(r=>setTimeout(r,5));
     assert.equal(first.live,0,'stream close unobserved');
     const event=requests.find(r=>r.endpoint==='event');
     const history=requests.find(r=>r.endpoint==='history');
     const at=(kind,request)=>first.journal.findIndex(r=>r.kind===kind&&r.request===request);
     assert.ok(at('stream-open',event.request)<at('request',history.request));
     assert.ok(at('close',event.request)>at('request',history.request));
     if(postReconnect){
       assert.ok(postDone,'actual ack and fresh post-reconnect UI marker');
       const posts=requests.filter(r=>r.method==='POST'),events=requests.filter(r=>r.endpoint==='event'),histories=requests.filter(r=>r.endpoint==='history');
       assert.equal(posts.length,1);assert.equal(events.length,2);assert.ok(histories.length>=2);
       assert.ok(first.journal.some(r=>r.kind==='prompt-body'&&r.request===posts[0].request&&r.matches));
       assert.ok(at('stream-open',events[0].request)<at('request',posts[0].request));
       assert.ok(at('response',posts[0].request)<at('request',events[1].request));
       assert.ok(at('stream-open',events[1].request)<at('request',histories.at(-1).request));
       for(const e of events)assert.ok(at('close',e.request)>at('stream-open',e.request));
     }
   }
 }
 result='PASS';
} catch {
 // Never print assertion actual/expected or error messages: they may
 // contain output from an untrusted endpoint or a launcher.
 process.exitCode=1;
} finally {
 clearTimeout(deadline);child?.kill('SIGKILL');await exit?.catch(()=>{});
 await Promise.all([first?.close(),second?.close()]);
 console.log(JSON.stringify({...receipt,first:first?.journal??[],second:second?.journal??[],result}));
}
