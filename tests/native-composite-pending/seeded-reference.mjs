import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';import{parseProgram,parseStmts}from'../../frontend/upstream/ref/src/parse.ts';
const here=import.meta.dirname,label=(name,title)=>`{errored fallback(e){<p>${title} error {e.message}</p>}{ {loading fallback{<p>${title} pending</p>}{<p>${title} {${name}}</p>}} }}`;
const out=[];
for(const arm of ['probe','no-probe']){
 const native=readFileSync(join(here,'seeded',arm,'app.rx'),'utf8');assert.equal(native.split(' <box>').length,2);const source=native.split(' <box>')[0].replace(/^import .*\n/,'').replace('readData(quantity)','fetch(quantity)')+` <div><p>Quantity {quantity}</p>${label('quote','Quote')}${label('derived','Derived')}${arm==='probe'?label('composite','Composite')+label('named','Named')+label('derivedProbe','DerivedProbe'):''}</div>\n}`;const rt=new Runtime(parseProgram(source));
 const ops=[['start'],['handler','quantity:=n=>n+1'],['land','quote',7],['handler','quantity:=n=>n+1'],['land','quote',9]];
 for(const [i,[op,target,v]] of ops.entries()){const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,v,false);out.push({arm,i,op,target,v,frames});}
}
console.log(JSON.stringify(out,null,2));
