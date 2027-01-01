import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const native=readFileSync(join(import.meta.dirname,'app.rx'),'utf8');
assert.equal(native.split('  <box>').length,2);
// Same declarations/handlers, inert HTML text transport only.
const source=native.split('  <box>')[0]+`  <div><p>{summary}</p><p>Suffix {suffix}</p><p>Join {joined}</p><p>JSON {explicit}</p><p>Length {str(lines.length)}</p><p>Other {str(other)}</p></div>
}`;
const steps=[null,'rename()','innerAppend()','append()','rename()','unrelated()','shrink()','clear()','append()'];
const rt=new Runtime(parseProgram(source));
const frames=steps.map((action,i)=>({i,action,frames:action===null?rt.step([]):rt.handler(parseStmts(action))}));
console.log(JSON.stringify(frames,null,2));
