import http from 'node:http';
import assert from 'node:assert/strict';
const cursor={next:null,previous:null};
const tokenCounts={input:0,output:0,reasoning:0,cache:{read:0,write:0}};
export async function createAuthFake({expected,requireAuth=true,redirectTo=null,allowPost=false}={}){
 const journal=[],sockets=new Set(),open=new Set();
 let id=0,invalid=0,connections=0,prompts=0;
 const server=http.createServer((req,res)=>{
  const request=++id;
  // No header, URL, body, secret or derivative recorded. Only fixed route
  // enums and booleans. Unknown requests fail closed before reading payload.
  const present=typeof req.headers.authorization==='string';
  const matches=present&&req.headers.authorization===expected;
  const path=req.url;
  const endpoint=path==='/api/event'?'event':
   path==='/api/session?limit=50&order=desc&archived=false'?'list':
   path==='/api/session/active'?'active':
   path==='/api/session/A/message?limit=50&order=desc'?'history':
   path==='/api/session/A/permission'?'permission':
   path==='/api/session/A/prompt'?'prompt':'unknown';
  const method=req.method==='GET'?'GET':req.method==='POST'?'POST':'other';
  journal.push({kind:'request',request,endpoint,method,present,matches});
  res.on('close',()=>{journal.push({kind:'close',request,finished:res.writableFinished});open.delete(request)});
  const finish=(status,payload,headers={})=>{
   const body=JSON.stringify(payload);
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Content-Length':Buffer.byteLength(body),...headers});
   res.end(body);journal.push({kind:'response',request,status});
  };
  if(endpoint==='unknown'||(endpoint==='prompt'?(!allowPost||method!=='POST'):method!=='GET')){invalid++;finish(400,{});return}
  if(requireAuth&&!matches){finish(401,{}, {'WWW-Authenticate':'Basic realm="OpenCode"'});return}
  if(redirectTo){finish(302,{}, {Location:redirectTo+(endpoint==='event'?'/api/event':'/api/session?limit=50&order=desc&archived=false')});return}
  if(endpoint==='prompt'){
   const parts=[];let size=0;
   req.on('data',b=>{size+=b.length;if(size<=1024)parts.push(b)});
   req.on('end',()=>{
    let match=false;
    try{const obj=JSON.parse(Buffer.concat(parts).toString('utf8'));match=size<=1024&&Object.keys(obj).length===1&&obj.text==='synthetic unsent draft'}catch{}
    journal.push({kind:'prompt-body',request,matches:match});
    if(!match||++prompts!==1){invalid++;finish(400,{});return}
    finish(200,{data:{type:'user',sessionID:'A',id:'auth-inbox'}});
   });
   return;
  }
  if(endpoint==='event'){
   connections++;
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
   res.flushHeaders();open.add(request);
   journal.push({kind:'response',request,status:200},{kind:'stream-open',request});
   res.write('event: server.connected\ndata: '+JSON.stringify({id:'auth-connected',type:'server.connected',created:1,data:{stream:'fixture-auth'}})+'\n\n');
   return;
  }
  const row={id:'A',title:'Shared session',projectID:'fixture',location:{directory:'/fixture/one/shared'},time:{created:1,updated:1},cost:0,tokens:tokenCounts};
  const data=endpoint==='list'?{data:[row],cursor}:
    endpoint==='active'?{data:{}}:
    endpoint==='history'?{data:[{id:'auth-history',type:'user',text:'A history v'+Math.max(1,connections),time:{created:1}}],cursor}:
    {data:[]};
  finish(200,data);
 });
 server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s))});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const base='http://127.0.0.1:'+server.address().port;
 return {base,journal,get invalid(){return invalid},get live(){return open.size},async close(){
  for(const s of sockets)s.destroy();
  await new Promise(resolve=>server.close(resolve));
 }};
}
