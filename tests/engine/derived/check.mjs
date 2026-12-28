// Writable derivations across first failure, retry, edits, refresh and optimistic layers.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {compileSolid, visible} from '../solid.mjs';
import {compareNative} from '../native.mjs';
import {generate} from '../../../scripts/blood.mjs';

async function run(file, turns, unsupportedNative) {
  const entry = join(import.meta.dirname, file);
  const compiled = await compileSolid(entry);
  const pending = new Map(), events = [{kind:'mount'}], frames = [];
  let serial = 0, buttons;
  let loads = 0;
  function request(method, value) {
    const call = Promise.withResolvers();
    pending.set(++serial, {...call, method, value});
    return call.promise;
  }
  const app = compiled.mount({api:{
    load() { ++loads; return request('load',{title: loads === 2 ? 'Loaded' : 'Reloaded', notes:[loads]}); },
    save(value) { return request('save',value); },
  }});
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
      if (ok) call.resolve(call.value); else call.reject(Error('unavailable'));
      events.push({kind:'reply', request, ok, error:{message:'unavailable'}});
    }
    await setImmediate(); app.flush();
    await setImmediate(); app.flush();
    const nativeLeaves = [];
    buttons = [];
    visible(app.root, nativeLeaves, buttons);
    frames.push({nativeLeaves, buttons:buttons.map(b => ({text:b.children[0].text,disabled:false})), inputs:[],
      pending:[...pending.keys()].map(request => ({request, method:pending.get(request).method}))});
  }
  try {
    for (const op of turns) await step(op);
    assert.equal(pending.size, 0);
  } finally { app.close(); }
  if (process.argv.includes('--solid-only')) console.log(frames.map(f => f.nativeLeaves));
  else if (unsupportedNative) {
    // The web trace still runs. Keep its known native gap explicit and
    // fail this check if it starts emitting before native parity is run.
    await assert.rejects(() => generate(entry), unsupportedNative);
    console.log(`${file}: native refusal verified; no frames compared`);
  } else compareNative(await generate(entry), {events,frames},entry);
  console.log(`${file}: ${frames.length} question frames on Solid 2.0.6`);
  return frames;
}
await run('app.rx', [null,-1,'Refresh',2,'Edit','Show','Refresh',3,'Edit','Save',-4,'Save',5]);
const effect = await run('effects.rx', [null,-1,'Refresh',2,'Refresh',3,'Save',-4,'Save',5],
  /effects\.rx:3: unsupported catch on a standing question: answer/);
assert.deepEqual(effect.slice(0, 6).map(f => f.nativeLeaves.find(text => text.startsWith('answers='))), [
  'answers=', 'answers=|Failed', 'answers=|Failed', 'answers=|Failed|Loaded',
  'answers=|Failed|Loaded', 'answers=|Failed|Loaded|Reloaded',
]);
