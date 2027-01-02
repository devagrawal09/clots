import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const here=import.meta.dirname,tick=['handler','tick:=n=>n+1'];
const ops={
 minimal:[['start'],tick,['land','data',42,false],tick,['handler','refresh data'],tick,['land','data','A',true],tick],
 'first-failure':[['start'],['land','data','A',true],tick,['handler','refresh data'],tick,['land','data',42,false],tick],
 quote:[['start'],['land','quote',10,false],['handler','more()'],tick,['land','quote','Quote-error',true],['handler','refresh quote'],tick,['land','quote',20,false],['handler','more()'],['land','quote',30,false],tick],
};
const label=(name,title)=>`{errored fallback(err){<p>${title} error {err.message}</p>}{ {loading fallback{<p>${title} pending</p>}{<p>${title} {${name}}</p>}} }}`;
const out=[];
for(const arm of ['composite','outer','quote-probe','quote-no-probe']){
 const native=readFileSync(join(here,'fixtures',arm,'app.rx'),'utf8');assert.equal(native.split(' <box>').length,2);
 const quote=arm.startsWith('quote');
 const reference=native.split(' <box>')[0].replace(/^import .*\n/,'').replace('readData()','fetch("data")').replace('readData(quantity)','fetch(quantity)')+` <div>
 ${quote?'<p>Quantity {quantity}</p>':''}<p>Tick {tick}</p>
 ${quote?label('quote','Quote'):label('data','Data')}
 ${quote?(arm==='quote-probe'?label('badge','Badge'):''):label('sample','Sample')}
 </div>\n}`;
 for(const sequence of quote?['quote']:['minimal','first-failure']){
  const rt=new Runtime(parseProgram(reference));
  let holding=true;
  for(const [i,[op,target,v,f]] of ops[sequence].entries()){
   if(op==='land'){assert.ok(holding);holding=false;}
   if(op==='handler'&&(target.startsWith('refresh ')||target==='more()')){assert.ok(!holding);holding=true;}
   const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,v,f);
   out.push({arm,sequence,i,op,target,v,f,frames,holding});
  }
 }
}
console.log(JSON.stringify(out,null,2));
