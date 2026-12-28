// Run with node --conditions=browser tests/engine/reader.mjs.
// Reader tests inspect typed RX directly, independently of the generator.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readPlan} from '../../frontend/reader/read.ts';

const entry = join(import.meta.dirname, 'inline.rx');
const plan = source => readPlan(entry, path => {
  if (path === entry) return source;
  throw Object.assign(Error(path), {code: 'ENOENT'});
});
const app = body => plan(`export default component Root() {\n${body}\n}`);
const definition = result => result.modules.get(entry).decls.find(d => d.isDefault);
const button = (result, index = 0) => definition(result).view[index].attrs[0].e.stmts;
const rejects = (read, expected) => assert.throws(read, error => {
  assert.match(error.message, expected);
  assert.doesNotMatch(error.message, /\bTS\d+\b|__clots_projection|rx-projection-mismatch|__clots_slot_/);
  return true;
});

const sites = plan(`
  component Badge(props) { <span>{props.caption}</span> }
  export default component Root() {
    <div><Badge caption={1}/><Badge caption={"Second"}/></div>
  }
`);
assert.deepEqual(definition(sites).view[0].children.map(site => sites.types.get(site).fields.caption.kind), ['number', 'string']);
const optional = plan(`
  type Props = { caption?: string; onPick?: () => void }
  component Badge(props: Props) {
    <button onClick={() => { if (props.onPick) props.onPick() }}>{props.caption ?? "empty"}</button>
  }
  export default component Root() {
    <div><Badge/><Badge caption={"Second"}/></div>
  }
`);
const [omitted, supplied] = definition(optional).view[0].children;
assert.deepEqual(omitted.attrs, []);
assert.deepEqual(optional.types.get(omitted).fields.caption, {kind: 'optional', item: {kind: 'string'}});
assert.equal(optional.types.get(omitted).fields.onPick.item.kind, 'fn');
assert.deepEqual(optional.types.get(supplied).fields.caption, {kind: 'string'});
rejects(() => plan(`
  component Badge(props: { caption: string }) { <span>{props.caption}</span> }
  export default component Root() { <Badge/> }
`), /RX type mismatch in view <Badge>.*caption/);
rejects(() => plan(`
  component Badge(props: { caption?: string }) { <span>{props.caption}</span> }
  export default component Root() { <Badge caption={1}/> }
`), /RX type mismatch in view (?:<Badge>|attribute caption).*number.*string/);
rejects(() => plan(`
  component Again() { <Again/> }
  export default component Root() { <Again/> }
`), /recursive-component: Again/);

const guarded = app(`
  source open := true
  source current: { title: string } | null := null
  source rows: { pin: boolean | null }[] := [{ pin: null }]
  source missing: string | undefined := undefined
  <button onClick={() => {
    if (open) { open := old => !old }
    if (current != null) {
      let prior = current
      current := null
    }
    if (rows[0].pin != null) rows[0].pin := null
    if (missing != undefined) missing := undefined
  }}>Edit</button>
  <button onClick={() => { if (open) open := false }}>Close</button>
`);
const [flip, clear, indexed, reset] = button(guarded);
const [remember, clearNow] = clear.t;
assert.deepEqual(guarded.types.get(flip.t[0].target), {kind: 'boolean'});
assert.deepEqual(guarded.types.get(button(guarded, 1)[0].t[0].target), {kind: 'boolean'});
assert.equal(guarded.types.get(remember.e).kind, 'record', 'reads still narrow inside the guard');
assert.deepEqual(guarded.types.get(clearNow.target), {kind: 'optional', item: {
  kind: 'record', fields: {title: {kind: 'string'}},
}});
assert.deepEqual(guarded.types.get(indexed.t[0].target), {kind: 'optional', item: {kind: 'boolean'}});
assert.deepEqual(guarded.types.get(reset.t[0].target), {kind: 'optional', item: {kind: 'string'}});
rejects(() => app(`
  source open := true
  <button onClick={() => { if (open) open := 7 }}>X</button>
`), /RX type mismatch in write to open.*boolean/);
rejects(() => app(`
  source current: { title: string } | null := null
  <button onClick={() => { current.title := "untouched" }}>X</button>
`), /RX type mismatch in write to current.*possibly 'null'/);
rejects(() => app(`
  source current: { title: string } | null := null
  <button onClick={() => { if (current != null) current.title := false }}>X</button>
`), /RX type mismatch in write to current.*string/);
rejects(() => app(`
  source rows: { pin: boolean }[] := [{ pin: true }]
  <button onClick={() => { rows["notAnIndex"].pin := true }}>X</button>
`), /RX type mismatch in write to rows/);
rejects(() => app(`
  source pair := { count: 1, done: true }
  <button onClick={() => {
    let key: "count" | "done" = pair.done ? "count" : "done"
    pair[key] := false
  }}>X</button>
`), /RX type mismatch in write to pair/);

const callback = app(`
  source rows := [1, 2, 3]
  source first := peek rows[0]
  <button onClick={() => {
    rows := old => {
      return filter(old, x => { if (x == 2) return false; return true }).map(x => { let y = x + 1; return y }).toSorted((a, b) => { return b - a })
    }
  }}>Transform</button>
  <span>{first}</span>
`);
const seed = definition(callback).decls[1].init;
assert.equal(seed.k, 'peek');
assert.deepEqual(callback.types.get(seed), {kind: 'number'});
assert.deepEqual(callback.types.get(seed.e), {kind: 'number'});
const sorting = button(callback)[0].e.stmts[0].e;
const comparator = sorting.args[0], mapper = sorting.f.o.args[0], predicate = sorting.f.o.f.o.args[1];
const num = {kind: 'number'};
assert.deepEqual(callback.types.get(comparator), {kind: 'fn', params: [num, num], result: num});
assert.deepEqual(callback.types.get(mapper.stmts[1].e), num);
assert.equal(callback.types.get(predicate).result.kind, 'boolean');
rejects(() => app(`
  source rows := [1, 2, 3]
  <button onClick={() => { rows := old => { return old.map(x => { return "wrong" }) } }}>X</button>
`), /RX type mismatch in write to rows.*string\[\].*number\[\]/);
rejects(() => app(`
  source rows := [1, 2, 3]
  <button onClick={() => { rows := old => old.toSorted((a,b) => { return "wrong" }) }}>X</button>
`), /RX type mismatch in call to toSorted.*string.*number/);
rejects(() => app(`
  source rows := [1, 2, 3]
  mapped = map(rows, x => { return x + 1 })
  <span>{mapped.length}</span>
`), /REACTIVE_WRITE_IN_OWNED_SCOPE.*statement-bodied closure/);

rejects(() => app(`source count: number := "bad"\n<span>{count}</span>`), /RX type mismatch in source initializer count.*number/);
rejects(() => app(`source count := 3\nsource copied: string := peek count\n<span>{copied}</span>`),
  /RX type mismatch in source initializer copied.*number.*string/);
rejects(() => app(`source data: any := 1\n<span>{data}</span>`), /unknown-type: data/);
rejects(() => app(`source node: HTMLElement | null := null\n<span>title</span>`), /dom-handle: node/);
rejects(() => app(`<span>{eval("1")}</span>`), /unsupported runtime-eval: eval/);
rejects(() => app(`<div onDrag={() => {}}/>`), /unsupported browser-drag-payload: onDrag/);
rejects(() => app(`source count := 0\nprev = pre count\n<span>{prev}</span>`), /unsupported previous-instant read \(pre\): count/);

const styled = body => plan(`import { theme as colors } from "clots"
  export default component Root() { source n := 0; action bump() { n := n + 1 }
    <div style={{ ${body} }} />
  }`);
assert.doesNotThrow(() => styled('direction: "row", h: "fill", bg: colors.surface'));
rejects(() => styled('colour: colors.surface'), /unknown-style-field: colour/);
rejects(() => styled('color: colors.surfac'), /RX type mismatch in view attribute style.*surfac/);
rejects(() => styled('gap: bump()'), /ACTION_CALLED_IN_OWNED_SCOPE.*bump/);
rejects(() => app(`<div style={{ bg: theme.surface }} />`), /theme/);
rejects(() => app('<wibble/>'), /unknown-element.*wibble/);
assert.doesNotThrow(() => styled('font: {size: 16}'));
assert.doesNotThrow(() => styled('font: {size: 16, face: "bold"}'));
rejects(() => styled('font: {size: 16, face: "heavy"}'), /RX type mismatch.*heavy/);

// An index into string[] is not evidence for a native style word, even when
// every initial element happens to be valid. Annotate the allowed union.
const styleWord = (field, value) =>
  field === 'font.face' ? `font: {size: 16, face: ${value}}` : `${field}: ${value}`;
for (const [field, words, diagnostic] of [
  ['w', '"fill", "hug"', /w needs a number, "fill" or "hug", but this is a string/],
  ['h', '"fill", "hug"', /h needs a number, "fill" or "hug", but this is a string/],
  ['direction', '"row", "col"', /direction needs "row" or "col", but this is a string/],
  ['align', '"start", "end"', /align needs "start", "center", "end" or "baseline", but this is a string/],
  ['justify', '"space-between", "space-around"', /justify needs .*"space-evenly", but this is a string/],
  ['font.face', '"regular", "bold"', /font\.face needs "regular" or "bold", but this is a string/],
]) {
  const style = styleWord(field, 'words[i]');
  rejects(() => app(`source i := 1
    words = [${words}]
    <div style={{ ${style} }} />`), diagnostic);
  rejects(() => app(`source i := 1
    words: string[] = [${words}, "invalid"]
    layout = { ${style} }
    <div style={layout} />`), diagnostic);
  assert.doesNotThrow(() => app(`source i := 999
    words: (${words.replace(', ', ' | ')})[] = [${words}]
    <div style={{ ${style} }} />`));
}

assert.doesNotThrow(() => plan(`import { theme as colors } from "clots"
  export default component Root() {
    source large := false
    base = {direction: "row", font: {size: 16, face: "regular"}, bg: colors.surface}
    alias = base
    layout = large ? {...alias, align: "center", w: "fill"} : {...alias, align: "end", w: "hug"}
    <div style={layout} />
  }`));
assert.doesNotThrow(() => app(`source styled := false
  layout = styled ? {w: "fill", font: {size: 13, face: undefined}} : undefined
  <div style={layout} />`));
assert.doesNotThrow(() => app('<div style={{w: undefined}} /><hr style={undefined} />'));
rejects(() => app(`layout = {direction: "row", unknownField: 1}
  <div style={layout} />`), /RX type mismatch in view attribute style.*unknownField/);
rejects(() => app(`source layout := {w: "fill"}
  <div style={layout} />`), /w needs a number, "fill" or "hug", but this is a string/);
rejects(() => app(`layout: {w: string} = {w: "fill"}
  <div style={layout} />`), /w needs a number, "fill" or "hug", but this is a string/);
console.log('RX reader: scoped writes, optional props, callback types, and RX diagnostics checked');
