// Until the reviewed controls runtime lands, a painted box must never
// silently stand in for a field, checkbox or submit target.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
const entry = join(import.meta.dirname, 'inline.rx');
for (const [markup,name] of [['<input/>','input'],['<textarea/>','textarea'],
  ['<input type="checkbox"/>','checkbox'],['<button type="submit">Go</button>','submit'],
  ['<form onSubmit={() => {}}/>','onSubmit']]) {
  const plan = readPlan(entry, () => `export default component Root() { ${markup} }`);
  assert.throws(() => generate(plan), new RegExp(name));
}
