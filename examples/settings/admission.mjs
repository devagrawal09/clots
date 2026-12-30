import assert from 'node:assert/strict';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
const compile=body=>generate(readPlan('/synthetic/settings.rx',()=>`export default component Settings(){ ${body} }`));
for(const [body,diagnostic] of [
 ['<dialog/>',/unsupported missing native attribute: dialog\.label/],
 ['<dialog label="Restore" onDismiss={()=>{}}/>',/dialog requires a sole conditional arm directly in the root stack/],
 ['<box modal={true}/>',/unsupported native attribute: box\.modal/],
 ['<field label="Name" autoFocus={true}/>',/unsupported native attribute: field\.autoFocus/],
 ['<field label="Name" ref={()=>{}}/>',/unsupported native attribute: field\.ref/],
 ['<box onShortcut={()=>{}}/>',/unsupported native attribute: box\.onShortcut/],
 ['<box onKeyDown={()=>{}}/>',/unsupported native attribute: box\.onKeyDown/],
 ['<form/>',/unsupported native element: form/]
]) assert.throws(()=>compile(body),diagnostic,body);
assert.ok(compile('<box label="Inline choice"><button label="Cancel" onActivate={()=>{}}/></box>').code.length>0);
console.log('PASS named malformed/orphan dialog, modal/focus/ref/shortcut/keydown/form refusals; native inline choice admitted');
