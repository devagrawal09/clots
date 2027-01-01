import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const native=readFileSync(join(import.meta.dirname,'fixtures/composite/app.rx'),'utf8');
assert.equal(native.split(' <box>').length,2);
const source=native.split(' <box>')[0].replace('import {readRows} from "./api"\n','').replace('await readRows()','await fetch("readRows")')+` <div>
{errored fallback(err){<p>Rows error {err.message}</p>}{ {loading fallback{<p>Rows pending</p>}{
<p>Count {rows.length}</p>
{for row in rows {<p>Row {row.id}:{row.label}</p>}}
}} }}
</div>
}`;
const rt=new Runtime(parseProgram(source));
const ops=[['start'],['land',[{id:2,label:'second'},{id:1,label:'first'}],false],['handler','refresh rows'],['land','bad',true],['handler','refresh rows'],['land',[{id:2,label:'recovered'}],false]];
const out=ops.map(([op,v,f],i)=>{
 const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(v)):rt.land('rows',v,f);
 const pending=[...rt.flights.values()].filter(f=>f.state==='pending').length;
 return {i,op,v,f,frames,pending};
});
console.log(JSON.stringify(out,null,2));
