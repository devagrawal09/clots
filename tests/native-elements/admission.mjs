import assert from 'node:assert/strict';
import {read} from '../../scripts/blood.mjs';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';

const entry = '/synthetic/entry.rx';
const compile = (body, declarations = '') => generate(readPlan(entry, () =>
  `export default component App() {\n${declarations}\n${body}\n}`));
const {code} = compile('<box><button label="Go" onActivate={() => { n := n+1 }} /><text value={str(n)} /></box>', 'source n := 0');
assert.match(code, /role: \.Some\(\.Button\)/);
assert.doesNotMatch(code, /resolve_names|NameSite|dom_prop|submit_site|submit_button|currentTarget|preventDefault|refs_1/);
const all = generate(readPlan(import.meta.dirname+'/app.rx',read));
assert.match(all.code, /t\.access_name\(/);
assert.match(all.code, /t\.replace_field\(/);
assert.match(all.code, /flag\(event.checked\)/);
assert.doesNotMatch(all.code, /\.LabelFor|AxHidden|ax_presentation|submit_click|NameSite|dom_prop|currentTarget|preventDefault/);
assert.throws(()=>compile('<div />'), /unsupported native element.*div/);
assert.throws(()=>compile('<button label="Go" onClick={() => {}} />'), /unsupported native attribute.*button.onClick/);
assert.throws(()=>compile('<button label="Go" onActivate={() => {}} role="link" />'), /unsupported native attribute.*button.role/);
assert.throws(()=>compile('<field value="x" onEdit={x => {}} />'), /missing native attribute.*field.label/);
assert.throws(()=>compile('<text value={4} />'), /RX type mismatch/);
assert.throws(()=>compile('<field label="x" value="x" multiline={m} onEdit={s => {}} />','source m := true'), /field.multiline must be a boolean literal/);
assert.throws(()=>compile('<field label="x" value="x" onEdit={e => { let x = e.target.value }} />'), /unsupported operation string.target/);
assert.throws(()=>compile('<box><text value="x" ><box /></text></box>'), /native leaf cannot have children/);
assert.throws(()=>compile('<button label="x" onActivate={(event) => {}} />'), /RX type mismatch/);
assert.doesNotThrow(()=>compile('<box><field label="name" value={s} onEdit={x => { s := x }} /><toggle label="ok" checked={b} onToggle={x => { b := x }} /></box>','source s := ""; source b := false;'));
console.log('Native contract accepted, browser names and wrong typed payloads refused');
const slotEntry = '/synthetic/slot.rx';
const slot = generate(readPlan(slotEntry, p => p === slotEntry ? `component Panel(props: {children: View}) { <box>{props.children}</box> }
export default component App() { <Panel><text value="Hello" /></Panel> }` : undefined));
assert.match(slot.code, /Hello/);
const asyncEntry = '/synthetic/async.rx';
const asyncPlan = readPlan(asyncEntry, p => p === '/synthetic/api.d.rx' ? 'export pure fn fetchLabel(): Promise<string>' : p === asyncEntry ?
  `import { fetchLabel } from "./api"
export default component App() {
  label = await fetchLabel()
  {errored fallback(err) { <text value={err.message} /> } {
    {loading fallback { <text value="Loading" /> } { <text value={label} /> }}
  }}
}` : undefined);
assert.equal(generate(asyncPlan).hosts.length,1);
console.log('Native component slots and typed async boundary generate');
