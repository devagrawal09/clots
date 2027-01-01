import {Runtime} from "../../frontend/upstream/ref/src/runtime.ts";
import {parseProgram,parseStmts} from "../../frontend/upstream/ref/src/parse.ts";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const arms=['peek-tick','tracked','peek-only','peek-tick-no-catch','peek-seeded'];
const ops=[['start'],['land','A',true],['handler','tick:=n=>n+1'],['handler','refresh data'],['land',42,false],['handler','tick:=n=>n+1']];
const out=[];
for (const arm of arms){
 const native=readFileSync(join(import.meta.dirname,'fixtures',arm,'app.rx'),'utf8');
 assert.equal(native.split(' <box>').length,2);
 assert.equal(native.split('import {readData} from "./api"\n').length,2);
 assert.equal(native.split('await readData()').length,2);
 // Only host mapping and markup change, as in pinned repository reference.mjs.
 // Source/memo declarations and expressions copied verbatim.
 const reference=native.split(' <box>')[0].replace('import {readData} from "./api"\n','').replace('await readData()','await fetch("readData")')+` <div>
  <p>Tick {tick}</p>
  {errored fallback(err){<p>Data error {err.message}</p>}{ {loading fallback{<p>Data pending</p>}{<p>Data {data}</p>}} }}
  {errored fallback(err){<p>Sample error {err.message}</p>}{ {loading fallback{<p>Sample pending</p>}{<p>Sample {sample}</p>}} }}
 </div>
}`;
 const rt=new Runtime(parseProgram(reference));
 for(const [i,[op,v,f]] of ops.entries()){
 const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(v)):rt.land('data',v,f);
 out.push({arm,i,op,v,f,frames});
 }
}
assert.deepEqual(JSON.parse(JSON.stringify(out)),JSON.parse(readFileSync(join(import.meta.dirname,"reference-frames.json"),"utf8")));
console.log("PASS pinned RX graph peek reference",out.length);
