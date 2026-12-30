import assert from 'node:assert/strict';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
import {read} from '../../scripts/blood.mjs';
import {loadModules} from '../../frontend/upstream/ref/src/modules.ts';
import {checkModules} from '../../frontend/upstream/ref/src/check.ts';
const entry=import.meta.dirname+'/app.rx';
assert.deepEqual(checkModules(loadModules(entry,read)).diags,[]);
const p=readPlan(entry,read);
const out=generate(p);
assert.deepEqual(out.hosts,[{name:'ping',params:['f64'],reply:'Result<f64, str>'}]);
assert.deepEqual(out.streams,[{name:'feed',params:['str'],item:'FeedStreamItem'}]);
console.log('PASS typed App stream generation and separate command signature');
const modes=[...p.hosts.values()].flatMap(m=>[...m].map(([name,sig])=>[name,sig.mode,sig.result.kind]));
assert.deepEqual(modes,[['feed','stream','record'],['ping','promise','number']]);
assert.match(out.code,/pub enum HostStreamCall \{\s+Feed\(str\)/);
assert.match(out.code,/pub enum HostStreamReply \{\s+Feed\(StreamPacket<FeedStreamItem>\)/);
assert.match(out.code,/pub enum HostCall \{\s+Ping\(f64\)/);
assert.match(out.code,/pub enum HostReply \{\s+Ping\(Result<f64, str>\)/);
const synthetic='/synthetic/app.rx',api='/synthetic/api.d.rx';
const src=(body)=>'import {read} from "./api"\nexport default component App(){\n'+body+'\n}';
const loading=(exp='str(n)')=>'{errored fallback(e){<text value={e.message}/>} {{loading fallback {<text value="wait"/>} {<text value={'+exp+'}/>}}}}';
const compile=(decl,body)=>{
  const plan=readPlan(synthetic,x=>x===synthetic?src(body):x===api?decl:undefined);
  return generate(plan);
};
const scalar=compile('export pure fn read(): AsyncIterable<number>','n=await* read()\n'+loading());
assert.deepEqual(scalar.streams,[{name:'read',params:[],item:'f64'}]);
assert.deepEqual(scalar.hosts,[]);
const alias=compile('export type Feed = AsyncIterable<{seq:number;text:string}>\nexport pure fn read(): Feed','n=await* read()\n'+loading('str(n.seq)'));
assert.deepEqual(alias.streams,[{name:'read',params:[],item:'ReadStreamItem'}]);
const ordinary=compile('export pure fn read(): Promise<number>','n=await read()\n'+loading());
assert.deepEqual(ordinary.hosts,[{name:'read',params:[],reply:'Result<f64, str>'}]);
assert.equal(ordinary.streams,undefined);
assert.doesNotMatch(ordinary.code,/HostStream(Call|Reply)|App\.accept_stream/);
const rows=[
 ['plain-await-stream','export pure fn read(): AsyncIterable<number>','n=await read()\n'+loading(),/plain await of AsyncIterable/],
 ['stream-await-promise','export pure fn read(): Promise<number>','n=await* read()\n'+loading(),/await-stream: requires a direct imported AsyncIterable/],
 ['unknown-item','export pure fn read(): AsyncIterable<unknown>','n=await* read()\n'+loading(),/invalid-host-wire-type: read/],
 ['function-item','export pure fn read(): AsyncIterable<(x:number)=>number>','n=await* read()\n'+loading(),/invalid-host-wire-type: read/],
 ['void-item','export pure fn read(): AsyncIterable<void>','n=await* read()\n'+loading(),/invalid-host-wire-type: read/],
 ['action-await-star','export pure fn read(): AsyncIterable<number>','source n:=0\naction run(){try{let x=await* read();n:=x}catch(e){}}\n<button label="Run" onActivate={()=>{run()}}/>',/unsupported await-stream/],
 ['dynamic-producer','export pure fn read(): AsyncIterable<number>','fn local()=>read()\nn=await* local()\n'+loading(),/await-stream: requires a direct imported AsyncIterable/],
 ['not-call','export pure fn read(): AsyncIterable<number>','n=await* read\n'+loading(),/unsupported await-stream/],
 ['effect-await-star','export pure fn read(): AsyncIterable<number>','source n:=0\neffect(n){let x=await* read()}\n<text value={str(n)}/>',/unsupported await-stream/],
];
for(const [id,decl,body,pattern] of rows) {
  assert.throws(()=>compile(decl,body),pattern,id);
  console.log('REFUSED',id);
}
console.log('PASS four typed positive controls and nine named source refusals');
