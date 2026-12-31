// Independent pinned RX interpreter; the pure host declaration is represented
// by the interpreter's synthetic fetch, controlled by the same result gates.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const here=import.meta.dirname;
const native=readFileSync(join(here,'app.rx'),'utf8');
assert.equal(native.split('  <box>').length,2);
assert.equal(native.split('import {readNotebook,ping} from "./api"\n').length,2);
assert.equal(native.split('await readNotebook()').length,2);
const source=native.split('  <box>')[0].replace('import {readNotebook,ping} from "./api"\n','').replace('await readNotebook()','await fetch("readNotebook")').replace('await ping(data)','await fetch("ping:"+str(data))').replace('await ping(9)','await fetch("ping:9")')+"  <div><p>Status {status}</p><p>Count {count}</p><p>Ledger {ledger}</p><p>Branch {branch}</p><p>Marker {runMarker}</p>{errored fallback(err){<p>Error {err.message}</p>}{loading fallback{<p>Loading</p>}{<p>Data {data}</p>}}}</div>\n}";
const actual=[];
for(const [arm,ops] of [['failure',[['start'],['land','unavailable',true],['handler','inspect()'],['handler','retry()'],['land',42,false],['handler','inspect()']]],['control',[['start'],['land',7,false],['handler','inspect()'],['handler','retry()'],['handler','inspect()'],['land',8,false],['handler','inspect()']]],['nearest',[['start'],['land','unavailable',true],['handler','nearest()']]],['argument',[['start'],['land','unavailable',true],['handler','argument()']]],['after-await',[['start'],['land','unavailable',true],['handler','afterAwait()'],['ping',9,false]]],['expression',[['start'],['land','unavailable',true],['handler','expressionCatch()']]],['plain',[['start'],['land','unavailable',true],['handler','runMarker:=n=>n+1;let item=data;runMarker:=n=>n+100'],['handler','retry()'],['land',42,false],['handler','runMarker:=n=>n+1;let item=data;runMarker:=n=>n+100']]],['effect',[['start'],['land','unavailable',true],['handler','effectMode:="uncaught"'],['handler','effectMode:="caught"'],['handler','retry()'],['land',42,false],['handler','effectMode:="healthy"']]],['probes',[['start'],['land','unavailable',true],['handler','probeLatest()'],['handler','probePeek()'],['handler','probePending()'],['handler','retry()'],['land',42,false],['handler','probeLatest()'],['handler','probePeek()'],['handler','probePending()']]]]){
 const rt=new Runtime(parseProgram(source));
 for(const [i,[method,value,failed]] of ops.entries()){
  const frames=method==='start'?rt.step([]):method==='handler'?rt.handler(parseStmts(value)):rt.land(method==='ping'?'\"ping:9\"':'data',value,failed);
  if(arm==='argument')assert.ok(![...rt.flights.keys()].some(k=>k.startsWith('ping:')));
  // Preserve the JSON convention: absent fields are not undefined literals.
  const row=JSON.parse(JSON.stringify({arm,i,method,value,failed,frames}));
  actual.push(row);console.log(JSON.stringify(row));
 }
}
assert.deepEqual(actual,JSON.parse(readFileSync(join(here,'reference-frames.json'),'utf8')));
console.log('PASS pinned RX imperative snapshot observations',actual.length);
