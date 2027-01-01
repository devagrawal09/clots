import {Runtime} from "../../frontend/upstream/ref/src/runtime.ts";
import {parseProgram,parseStmts} from "../../frontend/upstream/ref/src/parse.ts";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
const tick=['handler','tick:=n=>n+1'];
const arms={
'healthy-first': {outputs:['data','sample'],ops:[['start'],['land','data',42,false],tick,['handler','refresh data'],['land','data','A',true],tick]},
'memo-consumer': {outputs:['data','sample','downstream','probed'],ops:[['start'],['land','data','A',true],tick,['handler','refresh data'],['land','data',42,false],tick]},
'nested-left-first': {outputs:['data','other','sample'],ops:[['start'],['land','other','B',true],['land','data','A',true],tick,['handler','refresh data'],['land','data',42,false],tick,['handler','refresh other'],['land','other',8,false],tick]},
'nested-right-first': {outputs:['data','other','sample'],ops:[['start'],['land','data','A',true],['land','other','B',true],tick,['handler','refresh data'],['land','data',42,false],tick,['handler','refresh other'],['land','other',8,false],tick]},
};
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
assert.deepEqual(JSON.parse(JSON.stringify(out)),JSON.parse(readFileSync(join(import.meta.dirname,"extra-reference-frames.json"),"utf8")));
console.log("PASS pinned RX graph peek composition reference",out.length);
