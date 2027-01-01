import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const native=readFileSync(join(import.meta.dirname,'stream/app.rx'),'utf8');
assert.equal(native.split(' <box>').length,2);
const source=native.split(' <box>')[0].replace('import {feed} from "./api"\n','').replace('await* feed(query)','await* fetch("feed:"+str(query))')+` <div>
<p>Query {query}</p>
{errored fallback(e){<p>Direct error {e.message}</p>}{{loading fallback{<p>Direct pending</p>}{<p>Direct {pending? data}</p>}}}}
{errored fallback(e){<p>Memo error {e.message}</p>}{{loading fallback{<p>Memo pending</p>}{<p>Memo {verdict}</p>}}}}
{errored fallback(e){<p>Data error {e.message}</p>}{{loading on(query) fallback{<p>Data pending</p>}{<p>Data {data}</p>}}}}
</div>
}`;
const rt=new Runtime(parseProgram(source));
const ops=[['start'],['land','data',10,false],['land','data',11,false],['handler','query:=2'],['land','data',12,false],['handler','refresh data'],['land','data',13,false],['land','data','bad',true],['handler','query:=3'],['land','data',14,false]];
console.log(JSON.stringify(ops.map(([op,target,v,f],i)=>{
 const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,v,f);
 return {i,op,target,v,f,frames};
}),null,2));
