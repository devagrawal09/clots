import assert from 'node:assert/strict';
const {createFake,fixture:f}=await import('./fake-opencode.mjs');
const fake=await createFake();
try{
 const got=await (await fetch(fake.base+'/api/session?limit=50&order=desc&archived=false')).json();
 assert.deepEqual(got.data.map(x=>x.id),['A','B']);
 assert.deepEqual(got.data.map(x=>x.title),['Shared session','Shared session']);
 assert.deepEqual(got.data.map(x=>x.location.directory),['/fixture/one/shared','/fixture/two/shared']);
 assert.ok(got.data.every(x=>x.time.archived===undefined));
 const ev=await fetch(fake.base+'/api/event',{headers:{Accept:'text/event-stream'}});
 assert.equal(ev.status,200);assert.equal(ev.headers.get('content-type'),'text/event-stream');
 const reader=ev.body.getReader(),decoder=new TextDecoder();let text='';
 async function until(marker){
  for(let i=0;i<20&&!text.includes(marker);i++){const {value,done}=await reader.read();assert.equal(done,false);text+=decoder.decode(value,{stream:true})}
  assert.ok(text.includes(marker),marker);
 }
 await until('server.connected');
 fake.arm('B-held','GET','/api/session/B/message');
 const b=fetch(fake.base+'/api/session/B/message?limit=50&order=desc');
 await fake.waitFor(r=>r.kind==='gate-enter'&&r.gate==='B-held','B actual gate');
 assert.equal(fake.held('B-held'),true);fake.release('B-held');
 const one=await (await b).json();
 assert.equal(one.data.length,1);
 assert.equal(one.data[0].text,'B history v1');
 assert.equal(one.cursor.next,'fixture-B-old');
 assert.equal(one.cursor.previous,null);
 console.log(JSON.stringify({phase:'nonempty cursor not proof of older messages',count:one.data.length,cursor:one.cursor}));
 fake.arm('P-held','POST','/api/session/A/prompt');
 const post=fetch(fake.base+'/api/session/A/prompt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'first prompt'})});
 await fake.waitFor(r=>r.kind==='gate-enter'&&r.gate==='P-held','prompt held');
 const id=fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'M',ordinal:0,delta:'he'});
 fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'M',ordinal:0,delta:'dup-sentinel'},{id});
 fake.emit('session.text.delta',{sessionID:'A',assistantMessageID:'M',ordinal:0,delta:'llo'});
 await until('"delta":"llo"');assert.ok(text.includes('dup-sentinel'));
 assert.equal(fake.held('P-held'),true);assert.equal(fake.streamOpen(1),true);fake.release('P-held');
 assert.equal((await (await post).json()).data.id,'inbox-1');
 fake.addPermission(f.permission('P','A','shell','fixture','approval'));fake.addPermission(f.permission('Q','B','read','b','approval'));
 for(const [sid,rid,decision] of [['A','P','once'],['B','Q','reject']]){
  const reply=await fetch(fake.base+'/api/session/'+sid+'/permission/'+rid+'/reply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision})});
  assert.equal(reply.status,204);assert.deepEqual(fake.pending(sid),[]);
 }
 fake.setRunning('A',true);
 assert.deepEqual(await (await fetch(fake.base+'/api/session/A/interrupt?resume=false',{method:'POST'})).json(),{interrupted:true});
 assert.equal(fake.streamOpen(1),true);assert.equal(fake.countPosts(),4);
 fake.finishStream(1,{partial:true});
 await fake.waitFor(r=>r.kind==='stream-close'&&r.stream===1,'close');
 assert.deepEqual(fake.errors,[]);
 console.log(JSON.stringify({phase:'positive fake protocol',rows:fake.journal.length,requests:fake.requestCount(),posts:fake.countPosts()}));
}finally{await fake.close()}
const bad=await createFake();
try{
 bad.addPermission(f.permission('P','A','shell','fixture','approval'));
 const out=await fetch(bad.base+'/api/session/A/permission/P/reply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:'always'})});
 assert.equal(out.status,500);assert.equal(bad.errors.length,1);assert.equal(bad.pending('A').length,1);
 console.log(JSON.stringify({phase:'negative fake unauthorized decision',status:out.status,error:bad.errors[0]}));
}finally{await bad.close()}
const lost=await createFake({scenario:'loss'});
try{
 await assert.rejects(fetch(lost.base+'/api/session/A/prompt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'lost prompt'})}));
 assert.equal(lost.history('A').at(-1).text,'lost prompt');assert.equal(lost.countPosts(),1);
 assert.equal(lost.journal.filter(r=>r.kind==='lost-ack').length,1);assert.deepEqual(lost.errors,[]);
 console.log(JSON.stringify({phase:'loss fake',posts:lost.countPosts(),persisted:true}));
}finally{await lost.close()}

const unfiltered=await createFake();
try{
 const out=await fetch(unfiltered.base+'/api/session?limit=50&order=desc');
 assert.equal(out.status,500);
 assert.equal(unfiltered.errors.length,1);
 console.log(JSON.stringify({phase:'negative unfiltered session list',status:out.status,error:unfiltered.errors[0]}));
}finally{await unfiltered.close()}

const picker=await createFake({scenario:'picker'});
try{
 picker.malformedListOnce();
 const bad=await (await fetch(picker.base+'/api/session?limit=50&order=desc&archived=false')).json();
 assert.deepEqual(bad.data[0].location,{});
 assert.equal(picker.journal.filter(r=>r.kind==='malformed-session-list').length,1);
 const good=await (await fetch(picker.base+'/api/session?limit=50&order=desc&archived=false')).json();
 assert.equal(good.data[0].location.directory,'/fixture/one/shared');
 assert.equal(picker.countPosts(),0);assert.deepEqual(picker.errors,[]);
 console.log(JSON.stringify({phase:'malformed list once then fresh identity',missing:bad.data[0].location,fresh:good.data[0].location.directory,posts:picker.countPosts()}));
}finally{await picker.close()}

const empty=await createFake();
try {
 empty.setHistory('A',[]);
 const result=await (await fetch(empty.base+'/api/session/A/message?limit=50&order=desc')).json();
 assert.deepEqual(result,{data:[],cursor:{next:null,previous:null}});
 assert.deepEqual(empty.errors,[]);
 console.log(JSON.stringify({phase:'empty page cursor control',count:result.data.length,cursor:result.cursor}));
}finally{await empty.close()}
