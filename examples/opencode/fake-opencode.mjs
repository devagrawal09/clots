import http from 'node:http';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';

const LIMIT=65536;
const cursor={next:null,previous:null};
const stamp=()=>({created:1,updated:1});
const model={providerID:'fixture',id:'fixture'};
const tokens={input:0,output:0,reasoning:0,cache:{read:0,write:0}};
const user=(id,text)=>({id,type:'user',text,time:{created:1}});
const assistant=(id,content,complete=false)=>({id,type:'assistant',content,agent:'fixture',model,time:complete?{created:1,completed:2}:{created:1}});
const text=t=>({type:'text',text:t});
const tool=(id,name)=>({type:'tool',id,name,state:{status:'completed',input:{},content:[text('fixture result')]},time:{created:1,completed:2}});
const permission=(id,sessionID,action,resource,message)=>({id,sessionID,action,resources:[resource],message});

export async function createFake({scenario='main',gateMs=2500,promptPlan=[],historyPaging=null}={}) {
  assert.ok(['main','loss','invalid','picker','uncertainty','paging'].includes(scenario));
  assert.equal(typeof historyPaging==='function',scenario==='paging');
  assert.equal(Array.isArray(promptPlan),true);
  if(scenario!=='uncertainty')assert.equal(promptPlan.length,0);
  let promptAt=0;
  const bus=new EventEmitter();
  const journal=[], errors=[], gates=new Map(), streams=new Map(), sockets=new Set();
  const live=new Set(), histories=new Map([['A',[user('A-old','A history v1')]],['B',[user('B-old','B history v1')]]]);
  const permissions=new Map([['A',[]],['B',[]]]);
  let order=0, requestCount=0, streamCount=0, eventCount=0, closed=false, malformedList=false;
  const log=(kind,fields={})=>{const row={order:++order,kind,...fields};journal.push(row);bus.emit('row',row);return row};
  function bounded(p,label,ms=6000){
    let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout '+label)),ms)})]).finally(()=>clearTimeout(timer));
  }
  function waitFor(predicate,label,ms=6000){
    const past=journal.find(predicate);if(past)return Promise.resolve(past);
    let listener;return bounded(new Promise(resolve=>{listener=row=>{if(predicate(row))resolve(row)};bus.on('row',listener)}),label,ms).finally(()=>bus.off('row',listener));
  }
  function arm(label,method,path){
    assert.ok(!gates.has(label),'duplicate gate '+label);
    let done;const hold=new Promise(resolve=>{done=resolve});
    gates.set(label,{label,method,path,hold,done,entered:false,released:false});
  }
  function release(label){
    const gate=gates.get(label);assert.ok(gate?.entered&&!gate.released,label+' not held');
    gate.released=true;log('release',{gate:label,request:gate.request});gate.done(true);
  }
  function held(label){const g=gates.get(label);return !!g?.entered&&!g.released}
  async function pause(record){
    const gate=[...gates.values()].find(g=>!g.entered&&g.method===record.method&&g.path===record.path);
    if(!gate)return;
    gate.entered=true;gate.request=record.request;log('gate-enter',{gate:gate.label,request:record.request});
    let timer;
    try {await Promise.race([gate.hold,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('gate expired '+gate.label)),gateMs)})])}
    finally{clearTimeout(timer)}
  }
  function json(res,code,payload,request){
    assert.ok(!res.writableEnded&&!res.destroyed,'response already terminated');
    const body=JSON.stringify(payload);
    res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','Content-Length':Buffer.byteLength(body)});
    res.end(body);log('response',{request,status:code});
  }
  function noContent(res,request){res.writeHead(204,{'Cache-Control':'no-store'});res.end();log('response',{request,status:204})}
  async function readBody(req){
    let n=0;const chunks=[];
    for await(const c of req){n+=c.length;if(n>LIMIT)throw Error('oversize local request');chunks.push(c)}
    if(n===0)return null;
    assert.equal(req.headers['content-type']?.split(';')[0],'application/json');
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  function frame(event){return Buffer.from('event: '+event.type+'\ndata: '+JSON.stringify(event)+'\n\n')}
  function makeEvent(type,data,id){
    const e={id:id??'ev-'+(++eventCount),type,created:eventCount+1,data};
    if(['session.execution.started','session.execution.succeeded','session.execution.interrupted','session.step.started','session.step.ended','session.text.started','session.text.ended','session.reasoning.started','session.reasoning.ended','session.tool.input.started','session.tool.input.ended','session.tool.called','session.tool.success','session.tool.failed','session.inbox.delivered'].includes(type)){
      e.durable={aggregateID:data.sessionID??'fixture',seq:eventCount,version:type==='session.tool.success'||type==='session.tool.failed'?2:1};
    }
    return e;
  }
  function emit(type,data,{id,stream=streamCount,split=false}={}){
    const conn=streams.get(stream);assert.ok(conn&&!conn.closed,'no open stream '+stream);
    const event=makeEvent(type,data,id),wire=frame(event);
    if(split){
      const utf=wire.findIndex(x=>x>=0xc2);
      const at=utf>=0?utf+1:Math.floor(wire.length/2);
      conn.res.write(wire.subarray(0,at));conn.res.write(wire.subarray(at));
    }else conn.res.write(wire);
    log('event',{stream,event});
    return event.id;
  }
  function finishStream(stream=streamCount,{partial=false}={}){
    const conn=streams.get(stream);assert.ok(conn&&!conn.closed,'stream not open');
    if(partial){
      // Deliberately no terminating blank line; truncated multibyte scalar.
      const wire=Buffer.from('data: {"id":"partial","type":"session.text.delta","data":{"delta":"é"}}');
      const at=wire.findIndex(x=>x===0xc3);conn.res.write(wire.subarray(0,at+1));
    }
    conn.res.end();log('stream-end',{stream,partial});
  }
  function setHistory(id,items){assert.ok(histories.has(id));histories.set(id,structuredClone(items));log('history-state',{session:id,ids:items.map(x=>x.id)})}
  function setRunning(id,active){if(active)live.add(id);else live.delete(id);log('active-state',{session:id,active})}
  function setPermissions(id,items){assert.ok(permissions.has(id));permissions.set(id,structuredClone(items));log('permission-state',{session:id,ids:items.map(x=>x.id)})}
  function addPermission(p){setPermissions(p.sessionID,[...permissions.get(p.sessionID),p]);return p}
  function malformedListOnce(){assert.ok(!malformedList);malformedList=true}
  const server=http.createServer((req,res)=>{
    const number=++requestCount;
    void (async()=>{
      const url=new URL(req.url,'http://127.0.0.1'), path=url.pathname, method=req.method;
      res.on('close',()=>log('http-close',{request:number,finished:res.writableFinished}));
      if(method==='GET'&&path==='/api/event'){
        assert.equal(url.search,'');assert.equal(req.headers.accept,'text/event-stream');
        const record=log('request',{request:number,method,path,query:url.search,body:null});
        await pause(record);
        const stream=++streamCount;
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
        res.flushHeaders();const conn={res,closed:false,request:number};streams.set(stream,conn);
        res.on('close',()=>{conn.closed=true;log('stream-close',{stream,request:number})});
        log('stream-open',{stream,request:number,status:200});
        res.write(': fixture heartbeat\r\n\r\n');
        // Optional gate after actual response headers but before first semantic item.
        await pause({...record,method:'SSE_AFTER_HEADERS'});
        emit('server.connected',{stream:'fixture-'+stream},{stream,split:true});return;
      }
      const body=await readBody(req), record=log('request',{request:number,method,path,query:url.search,body});
      // Snapshot the response at physical server entry, before a gate.
      // This is not a snapshot cursor for the live stream.
      if(method==='GET'){
        assert.equal(body,null);
        let data;
        if(path==='/api/session'){
          assert.equal(url.search,'?limit=50&order=desc&archived=false');
          const rows=[
            {id:'A',title:'Shared session',projectID:'fixture',location:{directory:'/fixture/one/shared'},time:stamp(),cost:0,tokens},
            {id:'B',title:'Shared session',projectID:'fixture',location:{directory:'/fixture/two/shared'},time:stamp(),cost:0,tokens},
            {id:'archived-C',title:'Shared session',projectID:'fixture',location:{directory:'/fixture/archived/shared'},time:{...stamp(),archived:3},cost:0,tokens}
          ];
          const filtered=rows.filter(row=>row.time.archived===undefined);
          if(malformedList){
            malformedList=false;filtered[0].location={};
            log('malformed-session-list',{request:number,session:'A'});
          }
          data={data:filtered,cursor};
        }else if(path==='/api/session/active'){
          assert.equal(url.search,'');
          data={data:Object.fromEntries([...live].map(id=>[id,{type:'running'}]))};
        }else {
          const match=/^\/api\/session\/([^/]+)\/(message|permission)$/.exec(path);
          assert.ok(match,'unexpected GET '+path);
          const id=decodeURIComponent(match[1]);assert.ok(histories.has(id),'unknown session '+id);
          if(match[2]==='message'){
            if(historyPaging){
              const keys=[...url.searchParams.keys()];
              assert.equal(url.searchParams.get('limit'),'50');
              const token=url.searchParams.get('cursor');
              if(token===null){
                assert.equal(url.searchParams.get('order'),'desc');
                assert.deepEqual(keys.slice().sort(),['limit','order']);
              }else{
                // The opaque cursor itself carries the pinned server order.
                assert.equal(url.searchParams.has('order'),false);
                assert.deepEqual(keys.slice().sort(),['cursor','limit']);
              }
              const response=structuredClone(historyPaging({session:id,cursor:token,history:histories.get(id)}));
              assert.ok(response.status===200||response.status===503);
              if(response.status===200){
                assert.ok(Array.isArray(response.body.data)&&response.body.data.length<=50);
                log('paging-page',{request:number,session:id,cursor:token,ids:response.body.data.map(m=>m.id),next:response.body.cursor.next});
              }
              await pause(record);
              json(res,response.status,response.body,number);return;
            }
            assert.equal(url.search,'?limit=50&order=desc');
            const rows=[...histories.get(id)].reverse();
            // Pinned V2 returns an opaque next cursor on ANY nonempty page;
            // it is not evidence of another page, even for a one-row result.
            data={data:rows,cursor:{next:rows.length?'fixture-'+rows.at(-1).id:null,previous:null}};
            log('history-page',{request:number,session:id,count:rows.length,next:data.cursor.next});
          }else{
            assert.equal(url.search,'');data={data:permissions.get(id)};
          }
        }
        const captured=structuredClone(data);await pause(record);json(res,200,captured,number);return;
      }
      assert.equal(method,'POST');
      let match=/^\/api\/session\/([^/]+)\/prompt$/.exec(path);
      if(match){
        const id=decodeURIComponent(match[1]);assert.equal(url.search,'');
        let inboxID,drop;
        if(scenario==='uncertainty'){
          const expected=promptPlan[promptAt++];
          assert.ok(expected,'unsolicited or repeated prompt');
          assert.equal(id,expected.session);
          assert.deepEqual(body,{text:expected.text});
          assert.ok(['ack','drop'].includes(expected.outcome));
          inboxID=expected.inbox;
          drop=expected.outcome==='drop';
        }else{
          assert.equal(id,'A');
          assert.deepEqual(body,{text:scenario==='loss'?'lost prompt':scenario==='picker'?'retained picker draft':'first prompt'});
          assert.equal(journal.filter(r=>r.kind==='request'&&r.method==='POST'&&r.path.endsWith('/prompt')).length,1,'prompt duplicated');
          inboxID=scenario==='loss'?'inbox-loss':'inbox-1';
          drop=scenario==='loss';
        }
        // Accept server-side before acknowledgement, not a real model run.
        setHistory(id,[...histories.get(id),user(inboxID,body.text)]);
        log('prompt-accepted',{request:number,session:id,inboxID});
        await pause(record);
        if(drop){log('lost-ack',{request:number});res.destroy();return}
        json(res,200,{data:{id:inboxID,sessionID:id,type:'user',time:{created:2},payload:{text:body.text},delivery:'queue'}},number);
        return;
      }
      match=/^\/api\/session\/([^/]+)\/interrupt$/.exec(path);
      if(match){
        assert.equal(decodeURIComponent(match[1]),'A');assert.equal(url.search,'?resume=false');assert.equal(body,null);
        assert.equal(journal.filter(r=>r.kind==='request'&&r.method==='POST'&&r.path.endsWith('/interrupt')).length,1,'interrupt duplicated');
        await pause(record);json(res,200,{interrupted:live.has('A')},number);return;
      }
      match=/^\/api\/session\/([^/]+)\/permission\/([^/]+)\/reply$/.exec(path);
      assert.ok(match,'unexpected POST '+path);
      const id=decodeURIComponent(match[1]), requestID=decodeURIComponent(match[2]);
      assert.equal(url.search,'');
      const expected=id==='A'&&requestID==='P'?'once':id==='B'&&requestID==='Q'?'reject':null;
      assert.ok(expected,'unauthorized permission request '+id+'/'+requestID);
      assert.deepEqual(body,{decision:expected});
      assert.equal(journal.filter(r=>r.kind==='request'&&r.method==='POST'&&r.path===path).length,1,'permission duplicated');
      assert.ok(permissions.get(id).some(p=>p.id===requestID),'permission not pending');
      await pause(record);
      setPermissions(id,permissions.get(id).filter(p=>p.id!==requestID));
      noContent(res,number);
    })().catch(error=>{
      errors.push(String(error.message??error));log('server-error',{error:String(error.message??error)});
      if(!res.headersSent&&!res.destroyed)json(res,500,{error:'synthetic protocol violation'},number);
      else if(!res.destroyed)res.destroy();
    });
  });
  server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket))});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const base='http://127.0.0.1:'+server.address().port;
  async function close(){
    if(closed)return;closed=true;
    for(const g of gates.values())if(g.entered&&!g.released){g.released=true;log('forced-drain',{gate:g.label});g.done(false)}
    for(const socket of sockets)socket.destroy();
    await bounded(new Promise(resolve=>server.close(resolve)),'server close',3000);
  }
  return {base,journal,errors,gates,streams,arm,held,release,waitFor,emit,finishStream,close,
    setHistory,setRunning,setPermissions,addPermission,malformedListOnce,
    history:id=>structuredClone(histories.get(id)),pending:id=>structuredClone(permissions.get(id)),
    streamOpen:n=>!!streams.get(n)&&!streams.get(n).closed,
    countPosts:()=>journal.filter(r=>r.kind==='request'&&r.method==='POST').length,
    requestCount:()=>requestCount,log};
}
export const fixture={user,assistant,text,tool,permission,model,tokens};
