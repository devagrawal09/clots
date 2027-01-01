import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const native=readFileSync(join(import.meta.dirname,'app.rx'),'utf8');
assert.equal(native.split('  <box>').length,2);
const source=native.split('  <box>')[0].replace('import {readA,readB,ping} from "./api"\n','').replace('await readA()','await fetch("readA")').replace('await readB()','await fetch("readB")').replace('await ping(9)','await fetch("ping:9")').replace('await ping(10)','await fetch("ping:10")')+`  <div>
<p>Ledger {ledger}</p><p>Inner {innerMsg}</p><p>Outer {outerMsg}</p>
{errored fallback(err){<p>Data error {err.message}</p>}{{loading fallback{<p>Data pending</p>}{<p>Data {data}</p>}}}}
{errored fallback(err){<p>Other error {err.message}</p>}{{loading fallback{<p>Other pending</p>}{<p>Other {other}</p>}}}}
</div>
}`;
const all=[];
for(const [arm,a,b] of [['both-fail','A','B'],['second-healthy','A',7],['first-healthy',5,'B']]){
 const rt=new Runtime(parseProgram(source));
 const ops=[['start'],['land','data',a,typeof a==='string'],['land','other',b,typeof b==='string'],['handler','nested()'],['land','"ping:9"',9,false]];
 if(typeof a==='string')ops.push(['land','"ping:10"',10,false]);
 for(const [i,[op,target,value,failed]] of ops.entries()){
   const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,value,failed);
   const pendingFlights=[...rt.flights.entries()].filter(([,flight])=>flight.state==='pending').map(([key])=>key);
   const expected=i===0?['readA','readB']:i===1?['readB']:i===2?[]:i===3?['ping:9']:i===4&&typeof a==='string'?['ping:10']:[];
   assert.deepEqual(pendingFlights,expected);
   all.push({arm,i,op,target,value,failed,frames,pendingFlights});
 }
}
console.log(JSON.stringify(all,null,2));
