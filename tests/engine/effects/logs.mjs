// Fresh Chrome -> native log differential; the same retained screen is
// independently checked by compareNative (not simulated from log strings).
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {replay} from './chromium.mjs';
import {generate} from '../../../scripts/blood.mjs';
import {compareNative} from '../native.mjs';
import './logs-admission.mjs';

const here = import.meta.dirname;
const notes = resolve(here, '../../../examples/notes');
const {chromium} = await import(pathToFileURL(join(notes,'node_modules/playwright/index.mjs')).href);
const events = [{kind:'mount'}, ...[0,1,2,3,4,5,5,0].map(button=>({kind:'click',button}))];
const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
let suite, version;
try {
  version = browser.version();
  suite = await replay(browser, 'logs', events, {observeLog:true});
} finally { await browser.close(); }
let previous = [];
const frames = suite.frames.map(({logs, ...frame})=>{
  assert.ok(Array.isArray(logs));
  assert.deepEqual(logs.slice(0,previous.length),previous,'lost log entries');
  const added = logs.slice(previous.length); previous = logs;
  return {...frame, logs:added, pending:[], nativeLeaves:[
    ...frame.buttons.map(b=>b.text), ...Object.values(frame.outputs), ...frame.rows.map(row=>`Row ${row.id}`),
  ].filter(s=>s.trim())};
});
assert.ok(frames[0].logs.includes('log(first, 0, 0)'), 'mount log missing');
assert.ok(frames[0].logs.includes('log(second, 0, 0, null, null, false, null, undefined, 🌿)'), 'fmt mismatch');
assert.ok(frames[0].logs.includes('log()'), 'zero-argument log missing');
assert.deepEqual(frames[2].logs,[], 'unrelated write ran effect');
assert.deepEqual(frames[3].logs,[], 'equal write ran effect');
assert.deepEqual(frames[4].logs,[], 'moving existing rows reran effect');
assert.ok(frames[5].logs.includes('log(row-clean, 1, 1)'), 'row removal did not dispose');
assert.ok(frames[6].logs.includes('log(child-clean, 1)'), 'child removal did not dispose');
// The pinned RX parser treats the source string escape \\n as literal n.
assert.ok(frames[0].logs.includes(`log(${String.fromCharCode(0xd83c)}, linenbreak)`), 'UTF-16 log units missing');
const entry = join(here,'logs.rx');
const actual = compareNative(await generate(entry),{events,frames},entry);
if (process.env.OUT) writeFileSync(join(process.env.OUT,'logs.json'),JSON.stringify({chromium:version,events,frames,actual},null,2));
console.log(`${frames.length} native screens and log traces match Chromium ${version}`);
