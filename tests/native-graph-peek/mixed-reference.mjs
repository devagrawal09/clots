import {Runtime} from "../../frontend/upstream/ref/src/runtime.ts";
import {parseProgram,parseStmts} from "../../frontend/upstream/ref/src/parse.ts";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const tick=['handler','tick:=n=>n+1'];
const ops=[['start'],['land','data','A',true],tick,['land','other','B',true],tick,['handler','refresh data'],['land','data',42,false],tick,['handler','refresh other'],['land','other',8,false],tick];
const arms={'tracked-left':{outputs:['data','other','sample'],ops},'sampled-left':{outputs:['data','other','sample'],ops},unconsumed:{outputs:['data'],ops:[['start'],['land','data','A',true],tick,['handler','refresh data'],['land','data',42,false],tick]}};
const out=[];
for (const [arm,{outputs,ops}] of Object.entries(arms)){
 const native=readFileSync(join(import.meta.dirname,'fixtures',arm,'app.rx'),'utf8');
 assert.equal(native.split(' <box>').length,2);
 const reference=native.split(' <box>')[0].replace(/^import \{readData(?:,readOther)?\} from ".\/api"\n/,'').replace('await readData()','await fetch("readData")').replace('await readOther()','await fetch("readOther")')+' <div>\n <p>Tick {tick}</p>\n'+outputs.map(n=>{const label=n[0].toUpperCase()+n.slice(1);return `{errored fallback(err){<p>${label} error {err.message}</p>}{ {loading fallback{<p>${label} pending</p>}{<p>${label} {${n}}</p>}} }}`}).join('\n')+'\n </div>\n}';
 const rt=new Runtime(parseProgram(reference));
 for(const [i,[op,target,v,f]] of ops.entries()){
 const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,v,f);
 out.push({arm,i,op,target,v,f,frames});
 }
}
assert.deepEqual(JSON.parse(JSON.stringify(out)),JSON.parse(readFileSync(join(import.meta.dirname,"mixed-reference-frames.json"),"utf8")));
console.log("PASS pinned RX graph peek mixed reference",out.length);
