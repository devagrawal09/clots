// Replay the browser's actual event stream against the retained native loop.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {generate} from '../../../scripts/blood.mjs';
import {compareNative} from '../native.mjs';
import {assertEffects} from './chromium.mjs';

const trace = JSON.parse(readFileSync(process.argv[2], 'utf8'));
assertEffects(trace);
const selected = process.argv.slice(3);
for (const name of selected) assert.ok(trace.suites.some(s => s.name === name), `unknown effect case ${name}`);
for (const {name,events,frames} of trace.suites) {
  if (selected.length && !selected.includes(name)) continue;
  const entry = join(import.meta.dirname, `${name.split(":")[0]}.rx`);
  const expected = frames.map(frame => ({...frame, pending: [], nativeLeaves: [
    ...frame.buttons.map(b=>b.text), ...Object.values(frame.outputs), ...frame.rows.map(row=>`Row ${row.id}`),
  ].filter(s=>s.trim())}));
  const actual = compareNative(await generate(entry), {events,frames:expected}, entry);
  const nodes = new Map(), live = new Set();
  const rows = new Map(), instances = new Set();
  for (const [i,{inputs,buttons,focus}] of frames.entries()) {
    if (frames[i].rows.length || rows.size) {
      assert.equal(actual[i].rows.length,frames[i].rows.length);
      for (const [j,{node}] of frames[i].rows.entries()) {
        const id = actual[i].rows[j];
        if (!rows.has(node)) {
          assert.ok(!instances.has(id), `reused disposed row at frame ${i}`);
          rows.set(node,id); instances.add(id);
        }
        assert.equal(id,rows.get(node),`row identity at frame ${i}`);
      }
    }
    for (const [j,input] of inputs.entries()) {
      const id = actual[i].nodes[buttons.length+j];
      if (!nodes.has(input.node)) {
        assert.ok(!live.has(id), `reused disposed input at frame ${i}`);
        nodes.set(input.node,id); live.add(id);
      }
      assert.equal(id,nodes.get(input.node),`input identity at frame ${i}`);
      if (focus?.kind==='input' && focus.index===j) {
        const bytes = pos=>Buffer.byteLength(input.value.slice(0,pos));
        assert.deepEqual(actual[i].selection,[bytes(input.selection.start),bytes(input.selection.end)],
          `focused input selection at frame ${i}`);
      }
    }
  }
  console.log(`${name}: ${frames.length} settled native frames match Chromium ${trace.chromium}`);
}
