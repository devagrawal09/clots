import {assertSolidRuntime} from '../../frontend/solid-runtime.mjs';
import assert from 'node:assert/strict';
import {loadModules, checkModules, compileModules} from '../../frontend/tsx/rx/compiler.ts';
import {webViews} from '../../frontend/web-views.mjs';

function checked(source) {
  const set = loadModules('main.rx', () => source);
  assert.deepEqual(checkModules(set).diags, []);
  return set;
}
const plain = `export default component Root() {
  source n := 0
  <section><button onClick={() => { n := n + 1 }}>Retry</button>
    {if n { <span>{n}</span> }}
  </section>
}`;
const styled = `import { theme } from "clots"
export default component Root() {
  source n := 0
  <section style={{pad: 8}}><button style={{bg: theme.accent}} onClick={() => { n := n + 1 }}>Retry</button>
    {if n { <span style={{color: theme.text}}>{n}</span> }}
  </section>
}`;
const original = checked(plain);
const untouched = structuredClone(original.programs);
const view = webViews(original);
assert.equal(view, original);
assert.deepEqual(view.programs, untouched);
const expected = compileModules(checked(plain));
assert.deepEqual(compileModules(view), expected);
const withStyle = checked(styled);
const saved = structuredClone(withStyle.programs);
assert.deepEqual(compileModules(webViews(withStyle)), expected);
assert.deepEqual(withStyle.programs, saved);
console.log('Web projection preserves unstyled input and emits identical code after native style removal');

for (const renderer of ['@solidjs/universal','@solidjs/web']) {
  const deps = ['solid-js','@solidjs/signals',renderer];
  const files = deps.map(name => `app/node_modules/${name}/dist/index.js`);
  assertSolidRuntime(files,renderer);
  for (const name of deps) assert.throws(() => assertSolidRuntime(
    [...files,`compiler/node_modules/${name}/dist/index.js`],renderer), new RegExp(`${name}, found 2`));
}
