import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const native=readFileSync(join(import.meta.dirname,'app.rx'),'utf8');
assert.equal(native.split(' <box>').length,2);
const pairs=[['a','A'],['b','B'],...['sampledLeft','sampledRight','trackedLeft','uncaught','trackedUncaught'].map(n=>[n,n])];
const source=native.split(' <box>')[0].replace(/^import .*\n/,'').replace('await readData()','await fetch("a")').replace('await readOther()','await fetch("b")')+` <div>
 <p>Tick {tick}</p>
 ${pairs.map(([n,label])=>`{errored fallback(e){<p>${label} error {e.message}</p>}{ {loading fallback{<p>${label} pending</p>}{<p>${label} {${n}}</p>}} }}`).join('\n')}
 </div>
}`;
const tick=['handler','tick:=n=>n+1'];
const ops={
 'reject-first':[['start'],['land','a','A-error',true],tick,['land','b',3,false],['handler','refresh a'],['land','a',2,false],tick],
 'pending-first':[['start'],['land','b','B-error',true],tick,['land','a',2,false],tick,['handler','refresh b'],['land','b',3,false],tick],
 'healthy-first':[['start'],['land','a',2,false],tick,['land','b',3,false],tick],
 'healthy-reverse':[['start'],['land','b',3,false],tick,['land','a',2,false],tick],
 'no-tick-healthy':[['start'],['land','a',2,false],['land','b',3,false],tick],
 'no-tick-rejected-a':[['start'],['land','a','A-error',true],['land','b',3,false],tick],
 'no-tick-rejected-b':[['start'],['land','b','B-error',true],['land','a',2,false],tick],
 'caught-first-recover-a-then-b':[['start'],['land','a','A-error',true],tick,['handler','refresh a'],['land','a',2,false],['land','b',3,false],tick],
};
const out=[];
for(const [arm,steps] of Object.entries(ops)){
 const rt=new Runtime(parseProgram(source));
 let holds=new Set(['a','b']);
 for(const [i,[op,target,v,f]] of steps.entries()) {
  const frames=op==='start'?rt.step([]):op==='handler'?rt.handler(parseStmts(target)):rt.land(target,v,f);
  // Independent test driver accounting. Only authored controlled replies
  // and explicit quiet refreshes can change the expected request set.
  if(op==='land'){assert.ok(holds.delete(target));}
  if(op==='handler'&&target.startsWith('refresh ')){const n=target.slice(8);assert.ok(!holds.has(n));holds.add(n);}
  out.push({arm,i,op,target,v,f,frames,held:[...holds].sort()});
 }
}
console.log(JSON.stringify(out,null,2));
