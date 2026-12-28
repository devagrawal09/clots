// Run with node --conditions=browser tests/engine/reader.mjs
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';

const entry = join(import.meta.dirname, 'inline.rx');
const plan = source => readPlan(entry, () => source);
const result = plan(`
  component Badge(props) { <span>{props.caption}</span> }
  export default component Root() {
    <div><Badge caption={1}/><Badge caption={"Second"}/></div>
  }
`);
const sites = result.modules.get(entry).decls[1].view[0].children;
assert.deepEqual(sites.map(site => result.types.get(site).fields.caption.kind), ['number','string']);
assert.doesNotThrow(() => generate(result));
assert.throws(() => plan(`
  component Again() { <Again/> }
  export default component Root() { <Again/> }
`), /recursive-component: Again/);
assert.throws(() => plan(`
  export default component Root() { source count: number := "bad"; <span>{count}</span> }
`), /TS\d+/);
assert.throws(() => plan(`
  export default component Root() { source data: any := 1; <span>{data}</span> }
`), /unknown-type: data/);
console.log('RX types: site bindings, recursion, mismatched and unknown sources checked');
const styled = body => plan(`import { theme as colors } from "clots"
  export default component Root() { source n := 0; action bump() { n := n + 1 }
    <div style={{ ${body} }} />
  }`);
assert.doesNotThrow(() => generate(styled('direction: "row", h: "fill", bg: colors.surface')));
assert.throws(() => styled('colour: colors.surface'), /unknown-style-field: colour/);
assert.throws(() => styled('color: colors.surfac'), /TS\d+.*surfac/);
assert.throws(() => styled('gap: bump()'), /ACTION_CALLED_IN_OWNED_SCOPE.*bump/);
assert.throws(() => plan(`export default component Root() { <div style={{ bg: theme.surface }} /> }`), /theme/);
