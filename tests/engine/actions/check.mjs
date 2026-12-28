// Each positive request ID releases the typed host reply. A negative ID
// simulates transport failure using the same reply variant and error path.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {compileSolid, visible} from '../solid.mjs';
import {compareNative} from '../native.mjs';
import {generate} from '../../../scripts/blood.mjs';

const entry = join(import.meta.dirname, 'overlap.rx');
const compiled = await compileSolid(entry);
const events = [{kind:'mount'}], frames = [];
const pending = new Map();
let serial = 0;
const app = compiled.mount({api:{deliver(position, ticket) {
  const call = Promise.withResolvers();
  pending.set(++serial, {...call, ticket});
  return call.promise;
}}});
let buttons;
async function step(operation, expected = []) {
  if (typeof operation === 'string') {
    const button = buttons.findIndex(b => b.children[0].text === operation);
    assert.notEqual(button, -1, operation);
    events.push({kind:'click', button});
    buttons[button].props.onClick();
  } else if (operation) {
    const request = Math.abs(operation), job = pending.get(request);
    assert.ok(job, `unknown request ${request}`);
    pending.delete(request);
    const ok = operation > 0 && job.ticket >= 0;
    events.push({kind:'reply', request, ok, transport:operation < 0, error:{message:'rejected'}});
    if (ok) job.resolve(job.ticket); else job.reject(Error('rejected'));
  }
  await setImmediate(); app.flush();
  await setImmediate(); app.flush();
  buttons = [];
  const nativeLeaves = [];
  visible(app.root, nativeLeaves, buttons);
  for (const text of expected) assert.ok(nativeLeaves.includes(text), `${operation}: expected ${text} in ${nativeLeaves}`);
  frames.push({nativeLeaves, buttons:buttons.map(b => ({text:b.children[0].text,disabled:false})), inputs:[],
    pending:[...pending.keys()].map(request => ({request, method:'deliver'}))});
}
try {
  await step(null);
  await step('Send first', ['guess 1#11']);
  await step('Send same cell', ['guess 1#11','guess 1#12']);
  await step(2, ['guess 1#11','guess 1#12','cell 1=100']);
  await step('Pulse', ['pulse=1']);
  await step('Switch watch');
  await step(1, ['cell 1=123','history= +12 +11;last=11']);
  await step('Send other cell');
  await step('Send first');
  await step(4);
  await step('Bump cell 2');
  await step('Pulse', ['pulse=2']);
  await step(-3, ['cell 2=201']);
  await step('Relay twice');
  await step(5);
  await step(-6);
  await step('Audit first', ['launch=0;finish=0']);
  await step(-7, ['launch=31;finish=-31']);
  await step('Send first');
  await step('Delete cell 1');
  await step(8);
  assert.ok(!frames.at(-1).nativeLeaves.some(x => x.startsWith('cell 1=')));
  await step('Host error');
  await step(9, ['launch=24;finish=7']);
  await step('Send other cell');
  await step('Audit first');
  await step(11, ['launch=55;finish=31','guess 2#21']);
  await step(-10);
  await step('Write around', ['before=0;after=0']);
  await step(12, ['before=1;after=1']);
  assert.equal(pending.size,0);
} finally { app.close(); }
if (process.argv.includes('--solid-only')) {
  for (const [i, frame] of frames.entries()) console.log(i,frame.nativeLeaves.slice(frame.buttons.length).join(' | '));
} else {
  compareNative(await generate(entry), {events,frames},entry);
  console.log(`${frames.length} action frames match Solid 2.0.6`);
}
