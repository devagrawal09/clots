import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const tick=['handler','tick:=n=>n+1'];
const next=['handler','query:=n=>n+1'];
const retry=['handler','refresh data'];
const arms={
 'healthy-first':[['start'],tick,['land','data',42,false],retry,tick,['land','data','bad',true],next,tick,['land','data',9,false],next,['land','data',11,false]],
 'failure-first':[['start'],['land','data','bad',true],retry,tick,['land','data',9,false],next,['land','data','bad2',true],retry,['land','data',11,false]],
 'supersession':[['start'],next,tick,['land','"readData:1"',99,false],['land','data',7,false],next,['land','data',11,false]]
};
const out=[];
for(const seed of ['seeded','unseeded']){
 const native=readFileSync(join(import.meta.dirname,'fixtures',seed,'app.rx'),'utf8');
 assert.equal(native.split(' <box>').length,2);
 const source=native.split(' <box>')[0].replace('import {readData} from "./api"\n','').replace('await readData(query)','await fetch("readData:"+str(query))')+` <div>
<p>Tick {tick}</p><p>Query {query}</p>
{errored fallback(err){<p>Probe error {err.message}</p>}{ {loading fallback{<p>Probe pending</p>}{<p>Probe {probed}</p>}} }}
{errored fallback(err){<p>Direct error {err.message}</p>}{ {loading fallback{<p>Direct pending</p>}{<p>Direct {pending? data}</p>}} }}
{errored fallback(err){<p>Data error {err.message}</p>}{ {loading fallback{<p>Data pending</p>}{<p>Data {data}</p>}} }}
{errored fallback(err){<p>Derived error {err.message}</p>}{ {loading fallback{<p>Derived pending</p>}{<p>Derived {derived}</p>}} }}
</div>
}`;
 for(const [arm,ops] of Object.entries(arms)){
  const rt=new Runtime(parseProgram(source));
  for(const [i,[op,target,value,failed]] of ops.entries()){
   const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,value,failed);
   const pendingFlights=[...rt.flights.entries()].filter(([,f])=>f.state==='pending').map(([k])=>k);
   out.push({seed,arm,i,op,target,value,failed,frames,pendingFlights});
  }
 }
}
console.log(JSON.stringify(out,null,2));
