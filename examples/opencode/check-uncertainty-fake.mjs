import assert from 'node:assert/strict';
import {createFake,fixture as f} from './fake-opencode.mjs';
const x=await createFake({scenario:'uncertainty',promptPlan:[{session:'A',text:'one',outcome:'drop',inbox:'u1'},{session:'B',text:'two',outcome:'ack',inbox:'u2'}]});
let y;
try {
 y=await createFake({scenario:'uncertainty',promptPlan:[{session:'A',text:'three',outcome:'ack',inbox:'v1'}]});
 assert.notEqual(x.base,y.base);
 const send=(fake,id,text)=>fetch(fake.base+'/api/session/'+id+'/prompt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
 await assert.rejects(send(x,'A','one'));
 assert.equal(x.history('A').at(-1).id,'u1');assert.equal(x.history('A').at(-1).text,'one');
 assert.equal((await (await send(x,'B','two')).json()).data.id,'u2');
 y.arm('held','POST','/api/session/A/prompt');
 const pending=send(y,'A','three');
 await y.waitFor(r=>r.kind==='gate-enter'&&r.gate==='held','actually held');
 assert.equal(y.history('A').at(-1).id,'v1');assert.ok(y.held('held'));
 // Independent same-ID server and real live SSE while finite ACK held.
 const connected=await fetch(x.base+'/api/event',{headers:{Accept:'text/event-stream'}});
 assert.equal(connected.status,200);
 const reader=connected.body.getReader();const row=await reader.read();assert.ok(row.value.length);
 assert.ok(x.streamOpen(1)&&y.held('held'));
 y.release('held');assert.equal((await (await pending).json()).data.id,'v1');
 assert.equal(x.history('A').at(-1).text,'one');assert.equal(y.history('A').at(-1).text,'three');
 assert.equal(x.countPosts(),2);assert.equal(y.countPosts(),1);assert.deepEqual(x.errors,[]);assert.deepEqual(y.errors,[]);
 x.finishStream(1);await x.waitFor(r=>r.kind==='stream-close'&&r.stream===1,'close actual SSE');
 console.log(JSON.stringify({result:'PASS actual two-origin uncertainty protocol',posts:[x.countPosts(),y.countPosts()],retainedLost:x.history('A').at(-1).text,independent:y.history('A').at(-1).text}));
 // Extra POST outside plan rejected, visible independent negative.
 const extra=await send(x,'A','one');assert.equal(extra.status,500);assert.equal(x.errors.length,1);
 console.log(JSON.stringify({result:'PASS fake rejects unsolicited POST',status:extra.status,error:x.errors[0]}));
}finally{await Promise.all([x.close(),y?.close()])}
