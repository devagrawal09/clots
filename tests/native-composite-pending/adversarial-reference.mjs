import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const here=import.meta.dirname,tick=['handler','tick:=n=>n+1'],choose=['handler','chooseA:=!chooseA'];
const pairs=[['a','A'],['b','B'],['derived','Derived'],['both','Both'],['outer','Outer'],['ordinary','Ordinary'],['nested','Nested'],['caught','Caught'],['branch','Branch'],['derivedPending','DerivedPending']];
const label=(name,title)=>`{errored fallback(e){<p>${title} error {e.message}</p>}{ {loading fallback{<p>${title} pending</p>}{<p>${title} {${name}}</p>}} }}`;
const native=readFileSync(join(here,'adversarial/app.rx'),'utf8');assert.equal(native.split(' <box>').length,2);
const source=native.split(' <box>')[0].replace(/^import .*\n/,'').replace('readData()','fetch("a")').replace('readOther()','fetch("b")')+` <div><p>Tick {tick}</p><p>ChooseA {chooseA}</p>${pairs.map(([n,title])=>label(n,title)).join('\n')}</div>\n}`;
const arms={
 failure:[['start'],['land','a','A',true],choose,['land','b',3,false],tick,['handler','refresh a'],['land','a',2,false],choose,tick],
 reverse:[['start'],['land','b',3,false],choose,['land','a',2,false],tick,choose,['handler','refresh b'],['land','b','B',true],tick],
};
const out=[];
for(const [arm,ops] of Object.entries(arms)){
 const rt=new Runtime(parseProgram(source));const held=new Set(['a','b']);
 for(const [i,[op,target,v,f]] of ops.entries()){
  if(op==='land')assert.ok(held.delete(target));else if(op==='handler'&&target.startsWith('refresh ')){const n=target.slice(8);assert.ok(!held.has(n));held.add(n);}
  const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,v,f);
  out.push({arm,i,op,target,v,f,frames,held:[...held].sort()});
 }
}
console.log(JSON.stringify(out,null,2));
