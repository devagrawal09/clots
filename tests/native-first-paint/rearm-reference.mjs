import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const native=readFileSync(join(import.meta.dirname,'fixtures/rearm/app.rx'),'utf8');
assert.equal(native.split(' <box>').length,2);
const source=native.split(' <box>')[0].replace('import {readData} from "./api"\n','').replace('await readData(query)','await fetch("readData:"+str(query))')+` <div>
<p>Query {query}</p>
{errored fallback(err){<p>Data error {err.message}</p>}{ {loading on(query) fallback{<p>Waiting</p>}{<p>Data {data}</p>}} }}
</div>
}`;
const rt=new Runtime(parseProgram(source));
const ops=[['start'],['handler','query:=n=>n+1'],['land','"readData:1"',99,false],['land','data',7,false],['handler','query:=n=>n+1'],['land','data',11,false]];
const out=ops.map(([op,k,v,f],i)=>{
 const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(k)):rt.land(k,v,f);
 const pending=[...rt.flights.entries()].filter(([,f])=>f.state==='pending').map(([k])=>k);
 return {i,op,k,v,f,frames,pending};
});
console.log(JSON.stringify(out,null,2));
