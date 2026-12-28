// Use the recorded RX main runtime results with the pinned compiler. See README.md.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {generate} from '../../../../scripts/blood.mjs';
import {compareNative} from '../../native.mjs';
import events from './events.json' with {type:'json'};

const file = join(import.meta.dirname, 'reference.json');
const reference = JSON.parse(readFileSync(file));
assert.equal(reference.runtime,'00d07749677398fa3ca0178d0d86c01c08e9c033');
for (const [name, turns] of Object.entries(events)) {
  if (name === 'drafts' || (process.argv[2] && process.argv[2] !== name)) continue;
  const entry = join(import.meta.dirname, `${name}.rx`);
  const {buttons, outputs} = reference.suites[name];
  const frames = outputs.map(values => ({
    buttons: buttons.map(text=>({text, disabled:false})), inputs:[], pending:[],
    nativeLeaves: [...buttons,...values],
  }));
  compareNative(await generate(entry), {events:turns,frames}, entry);
  console.log(`${name}: ${frames.length} frames match Chromium ${reference.chromium} (RX runtime ${reference.runtime.slice(0,8)})`);
}
