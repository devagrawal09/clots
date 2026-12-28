// A standing question is reissued when one of its observed inputs changes.
// Unlike an action, only its newest reply is live.
import assert from 'node:assert/strict';
import stores from './stores.json' with {type:'json'};
import {join} from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {compileSolid, visible} from '../solid.mjs';
import {compareNative} from '../native.mjs';
import {generate} from '../../../scripts/blood.mjs';

async function run(file, turns, recordings) {
  const entry = join(import.meta.dirname, file);
  const compiled = await compileSolid(entry);
  const pending = new Map(), events = [{kind:'mount'}], frames = [];
  let serial = 0, buttons;
  const app = compiled.mount({api:{sample(position, ticket) {
    const call = Promise.withResolvers();
    pending.set(++serial, {...call, ticket});
    return call.promise;
  }}});
  async function step(op) {
    if (typeof op === 'string') {
      const button = buttons.findIndex(b => b.children[0].text === op);
      assert.notEqual(button, -1);
      buttons[button].props.onClick();
      events.push({kind:'click', button});
    } else if (op) {
      const request = Math.abs(op), call = pending.get(request), ok = op > 0;
      assert.ok(call, `unexpected reply ${request}`);
      pending.delete(request);
      if (ok) call.resolve(10 * call.ticket); else call.reject(Error('unavailable'));
      events.push({kind:'reply', request, ok, error:{message:'unavailable'}});
    }
    await setImmediate(); app.flush();
    await setImmediate(); app.flush();
    const nativeLeaves = [];
    buttons = [];
    visible(app.root, nativeLeaves, buttons);
    frames.push({nativeLeaves, buttons:buttons.map(b => ({text:b.children[0].text,disabled:false})), inputs:[],
      pending:[...pending.keys()].map(request => ({request, method:'sample'}))});
  }
  try {
    for (const op of turns) await step(op);
    assert.equal(pending.size, 0);
  } finally { app.close(); }
  if (recordings) {
    // Both Chromium runs use the pinned compiler and Solid 2.0.6. Only
    // 00d07749 snapshots a whole store inside latest; the pin checks
    // the retired $TARGET. Verify the pin too, before comparing native.
    assert.deepEqual(frames.map(f=>f.nativeLeaves.slice(f.buttons.length)), recordings.pin);
    for (const [i,f] of frames.entries()) {
      f.nativeLeaves = [...f.nativeLeaves.slice(0,f.buttons.length), ...recordings['00d07749'][i]];
    }
  }
  if (process.argv.includes('--solid-only')) console.log(frames.map(f => f.nativeLeaves.slice(3)));
  else compareNative(await generate(entry), {events,frames},entry);
  console.log(`${file}: ${frames.length} question frames on Solid 2.0.6`);
  return frames;
}
const areas = await run('areas.rx',[null,1,-2,'Choose','Retry B',3,'Retry A',-4,'Retry A',5]);
assert.deepEqual(areas[1].nativeLeaves.slice(3), ['Fixed','A=10','Wait B','Chosen=10']);
const dial = await run('question.rx',[null,'Next choice',2,-1,'Refresh','Refresh',4,-3,'Refresh',-5,'Refresh',6,'Next choice','Pulse',7]);
assert.deepEqual(dial[13].nativeLeaves.slice(-2), ['selected=2;pulse=1','answer=20;latest=20;pending=yes']);
assert.equal(dial[14].nativeLeaves.at(-1), 'answer=30;latest=30;pending=no');
await run('stores.rx',[null,'Hold','Tick',1,'Swap'],stores);
