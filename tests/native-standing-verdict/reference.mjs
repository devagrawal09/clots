import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
function sourceFor(rearm){
const native=readFileSync(join(import.meta.dirname,rearm?'rearm/app.rx':'app.rx'),'utf8');
assert.equal(native.split(' <box>').length,2);
return native.split(' <box>')[0].replace('import {readData} from "./api"\n','').replace('await readData(query)','await fetch("readData:"+str(query))')+` <div>
<p>Query {query}</p><p>Tick {tick}</p>
{errored fallback(err){<p>Direct error {err.message}</p>}{ {loading fallback{<p>Direct pending</p>}{<p>Direct {pending? data}</p>}} }}
{errored fallback(err){<p>Memo error {err.message}</p>}{ {loading fallback{<p>Memo pending</p>}{<p>Memo {verdict}</p>}} }}
{errored fallback(err){<p>Data error {err.message}</p>}{ {loading${rearm?" on(query)":""} fallback{<p>Data pending</p>}{<p>Data {data}</p>}} }}
</div>
}`;
}
const arms={
 'held-superseded':[['start'],['land','data',10,false],['handler','query:=2'],['handler','tick:=n=>n+1'],['handler','query:=3'],['land','"readData:2"',999,false],['land','data','A',true],['handler','refresh data'],['land','data',10,false],['handler','query:=4'],['land','data',10,false],['handler','query:=5'],['land','data','B',true],['handler','query:=6'],['handler','tick:=n=>n+1'],['land','data',11,false],['handler','refresh data'],['land','data',12,false]],
 'failure-first':[['start'],['land','data','A',true],['handler','query:=2'],['land','data',4,false],['handler','refresh data'],['land','data','B',true],['handler','refresh data'],['land','data',4,false],['handler','query:=3'],['land','data',4,false]],
 'quiet-held':[['start'],['land','data',10,false],['handler','query:=2'],['handler','refresh data'],['land','data',11,false],['handler','query:=3'],['land','data',11,false]],
 'rearm':[['start'],['land','data',10,false],['handler','query:=2'],['land','data',11,false],['handler','refresh data'],['land','data',12,false]]
};
const out=[];
for(const [arm,ops] of Object.entries(arms)){
 const rt=new Runtime(parseProgram(sourceFor(arm==="rearm")));
 for(const [i,[op,target,value,failed]] of ops.entries()){
   const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,value,failed);
   const pending=[...rt.flights.entries()].filter(([,f])=>f.state==='pending').map(([k])=>k);
   out.push({arm,i,op,target,value,failed,frames,pending});
 }
}
console.log(JSON.stringify(out,null,2));
