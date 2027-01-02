import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const here=import.meta.dirname;
const label=(name,title,rearm)=>`{errored fallback(e){<p>${title} error {e.message}</p>}{ {loading ${rearm?'on(quantity) ':''}fallback{<p>${title} pending</p>}{<p>${title} {${name}}</p>}} }}`;
const out=[];
for(const arm of ['transfer','rearm','rearm-no-probe']){
 const native=readFileSync(join(here,'held',arm,'app.rx'),'utf8');assert.equal(native.split(' <box>').length,2);
 const probe=arm!=='rearm-no-probe';
 const source=native.split(' <box>')[0].replace(/^import .*\n/,'').replace('readData(quantity)','fetch(quantity)')+` <div><p>Quantity {quantity}</p>${label('quote','Quote',arm!=='transfer')}${probe?label('composite','Composite',false)+label('named','Named',false):''}</div>\n}`;
 const rt=new Runtime(parseProgram(source));
 const ops=arm==='transfer'?[['start'],['land','quote',10,false],['handler','quantity:=n=>n+1'],['handler','refresh quote'],['land','quote',20,false]]:[['start'],['land','quote',10,false],['handler','quantity:=n=>n+1'],['land','quote',20,false],['handler','quantity:=n=>n+1'],['land','quote','E',true],['handler','refresh quote'],['land','quote',30,false]];
 for(const [i,[op,target,v,f]] of ops.entries()){
  const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,v,f);out.push({arm,i,op,target,v,f,frames});
 }
}
console.log(JSON.stringify(out,null,2));
