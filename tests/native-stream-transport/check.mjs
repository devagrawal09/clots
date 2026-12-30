import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,workspace} from '../../scripts/blood.mjs';

checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-stream-transport-'));
const journal=[], streams=new Map(), sockets=new Set();
let child;
const event=(id,text,kind='delta')=>`event: ${kind}\r\nid: ${id}\r\ndata: ${text}\r\n\r\n`;
const split=(res,text)=>{
  const bytes=Buffer.from(text);
  for(let i=0;i<bytes.length;i++)res.write(bytes.subarray(i,i+1));
};
const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'), mode=u.searchParams.get('case');
  journal.push({event:'arrive',method:req.method,path:u.pathname,mode});
  if(u.pathname==='/stream'&&req.method==='GET'&&['read','full','clean','invalid','oversize'].includes(mode)&&!streams.has(mode)){
    assert.equal(req.headers.accept,'text/event-stream');
    let resolveClose;
    const closed=new Promise(r=>resolveClose=r);
    const s={res,closed,command:false};
    streams.set(mode,s);
    res.on('close',()=>{journal.push({event:'stream-close',mode,ended:res.writableEnded});resolveClose()});
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'close'});
    split(res,': heartbeat\r\nevent: delta\r\nid: 1\r\ndata: café 🦀\r\ndata: second\r\n\r\n');
    journal.push({event:'write',mode,id:1});
    if(mode==='clean')res.end();
    else if(mode==='invalid') {split(res,event(2,'ok','unexpected'));journal.push({event:'invalid-write',mode});}
    else if(mode==='oversize'){split(res,event(2,'x'.repeat(33)));journal.push({event:'oversize-write',mode});}
    // read/full deliberately remain open; no later item until command.
    return;
  }
  if(u.pathname==='/command'&&req.method==='POST'&&['read','full'].includes(mode)){
    const s=streams.get(mode);
    let body='';for await(const chunk of req) body+=chunk;
    if(!s||s.command||s.res.destroyed||s.res.writableEnded||body!=='ping'){
      res.writeHead(409);res.end('bad command');return;
    }
    s.command=true;
    journal.push({event:'command-while-stream-open',mode,body});
    res.writeHead(200,{'Content-Type':'text/plain','Content-Length':2,'Connection':'close'});res.end('ok');
    for(const [id,text] of [[2,'two'],[3,'three'],[4,'four']]){
      split(s.res,event(id,text));journal.push({event:'write',mode,id});
    }
    // No end; reader must cancel or close full queue and socket.
    return;
  }
  res.writeHead(404);res.end('unexpected');
});
server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket))});
const delayReject=ms=>new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('bounded wait expired')),ms);t.unref()});
try{
  workspace(out);
  const app=join(out,'apps/stream_probe'),binary=join(out,'stream-probe');
  mkdirSync(app);
  // Net explicitly granted only to this standalone test, not Clots app default.
  writeFileSync(join(app,'package.blood'),`Package {
    name: "stream_probe"
    entry: "stream_probe.main"
    caps: [.Env, .Stdio, .Net, .Clock, .Scheduler, .Fs, .Process, .Random]
    deps: [Dep { name: "http", caps: [.Net, .Clock, .Scheduler, .Fs, .Process, .Random] }]
}\n`);
  copyFileSync(join(import.meta.dirname,'main.blood'),join(app,'main.blood'));
  build(out,'stream_probe',binary);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const base=`http://127.0.0.1:${server.address().port}`;
  let stdout='',stderr='';
  child=spawn(binary,[base],{cwd:out,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',b=>{stdout+=b;process.stdout.write(b)});
  child.stderr.on('data',b=>{stderr+=b;process.stderr.write(b)});
  const exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}))});
  const result=await Promise.race([exited,delayReject(30000)]);
  child=undefined;
  assert.deepEqual(result,{code:0,signal:null},stderr);
  for(const mode of ['read','full','clean','invalid','oversize'])assert.match(stdout,new RegExp('PASS '+mode+' terminal='));
  assert.match(stdout,/read actual Full at item 4/);
  assert.match(stdout,/full actual Full at item 4/);
  assert.match(stdout,/real idle poll witnessed/);
  assert.match(stdout,/close returned original rejected item 4/);
  assert.equal(streams.size,5);
  await Promise.race([Promise.all([...streams.values()].map(s=>s.closed)),delayReject(3000)]);
  for(const mode of ['read','full']){
    assert.equal(journal.filter(x=>x.event==='command-while-stream-open'&&x.mode===mode).length,1);
    assert.deepEqual(journal.filter(x=>x.event==='write'&&x.mode===mode).map(x=>x.id),[1,2,3,4]);
  }
  assert.equal(journal.filter(x=>x.event==='arrive').length,7,'one GET per stream, one independent POST for read/full; no polls/reconnects');
  assert.equal(journal.filter(x=>x.event==='stream-close').length,5);
  for(const mode of ['read','full','invalid','oversize']) {
    assert.equal(journal.find(x=>x.event==='stream-close'&&x.mode===mode)?.ended,false,'client closed still-open stream');
  }
  console.log('PASS actual loopback command while streaming, fragmented UTF8, bounded/coalesced delivery, cancellation/close, explicit invalid/oversize terminal');
}finally{
  if(child)child.kill('SIGKILL');
  for(const socket of sockets)socket.destroy();
  if(server.listening)await new Promise(r=>server.close(r));
  console.log(JSON.stringify(journal,null,2));
  rmSync(out,{recursive:true,force:true});
}
