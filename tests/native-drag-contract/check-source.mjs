import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
const compile=body=>generate(readPlan('/synthetic/drag.rx',()=>`export default component App(){ ${body} }`));
const source='<dragHandle label="source" payload="A α"/>';
const target='<dropTarget label="target" onDrop={payload=>{}}/>';
const app=join(import.meta.dirname,'app.rx');
const full=()=>generate(readPlan(app,p=>readFileSync(p,'utf8')));
const mode=process.argv[2]??'red';
assert.ok(['red','enabled'].includes(mode));
if(mode==='red'){
 assert.throws(()=>compile(source),/unsupported native element: dragHandle/);
 assert.throws(()=>compile(target),/unsupported native element: dropTarget/);
 assert.throws(full,/unsupported native element: (dragHandle|dropTarget)/);
 console.log('PASS baseline actual named refusal of both proposed native leaves and composed fixture (not feature support)');
}else{
 // Expected public source contract after implementation. A source or
 // target must be checked as a leaf, with its required, typed property.
 assert.ok(compile(source).code.length>0);
 assert.ok(compile(target).code.length>0);
 const checked=full();
 assert.deepEqual(checked.hosts,[]);assert.equal(checked.streams,undefined);
 for(const marker of ['drag: .Source','drag: .Target','port: .DragPayload','t.drag_payload(','event.kind is .Drop','projection.drop_payload(records,event)','unit_string(mut app.heap, move payload)']){
  assert.ok(checked.code.includes(marker),marker);
 }
 for(const [body,diagnostic] of [
  ['<dragHandle label="missing"/>',/payload/],
  ['<dragHandle label="wrong" payload={42}/>',/type mismatch|payload/],
  ['<dragHandle label="wrong" payload={{id:"A"}}/>',/type mismatch|payload/],
  ['<dragHandle label="source" payload="A" onActivate={()=>{}}/>',/unsupported native attribute: dragHandle\.onActivate/],
  ['<dropTarget label="missing"/>',/onDrop/],
  ['action wrong(value:number){} <dropTarget label="wrong" onDrop={wrong}/>',/type mismatch|onDrop/],
  ['<dropTarget label="wrong" onDrop={payload=>{}} payload="A"/>',/unsupported native attribute: dropTarget\.payload/],
  ['<dragHandle label="source" payload="A"><text value="child"/></dragHandle>',/children|leaf/],
  ['<dropTarget label="target" onDrop={payload=>{}}><text value="child"/></dropTarget>',/children|leaf/],
  ['<button label="ordinary" onActivate={()=>{}} onDrop={payload=>{}}/>',/unsupported native attribute: button\.onDrop/],
  ['<box onPointerDown={()=>{}}/>',/unsupported native attribute: box\.onPointerDown/]
 ])assert.throws(()=>compile(body),diagnostic,body);
 console.log('PASS checked native string payload, typed target callback, leaf and ordinary-control refusals');
}
