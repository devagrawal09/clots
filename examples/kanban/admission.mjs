// Reject unsupported author events before emitting a partial board.
import assert from 'node:assert/strict';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
const compile=body=>generate(readPlan('/synthetic/kanban.rx',()=>`export default component Board(){ ${body} }`));
const cases=[
 ['<box onPointerDown={()=>{}}/>',/unsupported native attribute: box\.onPointerDown/],
 ['<button label="Move" onDrag={()=>{}}/>',/unsupported native attribute: button\.onDrag/],
 ['<box onDrop={()=>{}}/>',/unsupported native attribute: box\.onDrop/],
 ['<box onShortcut={()=>{}}/>',/unsupported native attribute: box\.onShortcut/],
 ['<canvas/>',/unsupported native element: canvas/],
 ['<box style={{position:"absolute"}}/>',/unknown-style-field: position/]
];
for(const [body,diagnostic] of cases)assert.throws(()=>compile(body),diagnostic,body);
assert.ok(compile('<button label="Move" onActivate={()=>{}}/>').code.length>0);
console.log('PASS six named unsupported native pointer/drag/position/shortcut controls; ordinary native button admitted');
