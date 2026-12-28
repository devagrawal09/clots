// Replay the browser's actual event stream against the retained native loop.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {generate} from '../../../scripts/blood.mjs';
import {compareNative} from '../native.mjs';
import {assertEffects} from './chromium.mjs';

const trace = JSON.parse(readFileSync(process.argv[2], 'utf8'));
assertEffects(trace);
for (const {name,events,frames} of trace.suites) {
  if (process.argv[3] && name !== process.argv[3]) continue;
  const entry = join(import.meta.dirname, `${name}.rx`);
  const expected = frames.map(frame => ({...frame, pending: [], nativeLeaves: [
    ...frame.buttons.map(b=>b.text), ...Object.values(frame.outputs), ...frame.rows.map(row=>`Row ${row.id}`),
  ].filter(s=>s.trim())}));
  compareNative(await generate(entry), {events,frames:expected}, entry);
  console.log(`${name}: ${frames.length} settled native frames match Chromium ${trace.chromium}`);
}
