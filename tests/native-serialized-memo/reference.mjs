// Independent pinned RX interpreter; no native code, browser or DOM parity.
// Identical declarations and handlers; HTML text interpolation is solely a
// transport for the scalar/string observations expected in the native UI.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const here=import.meta.dirname;
const native=readFileSync(join(here,'app.rx'),'utf8');
assert.equal(native.split('  <box>').length,2);
const source=native.split('  <box>')[0]+`  <div><p>Snapshot {summary}</p><p>Scalar {record.child.b}</p><p>Other {other}</p><p>Settings {settingsSummary}</p><p>Theme {prefs.appearance.theme}</p><p>Notification {prefs.notifications[1]}</p><p>Extent {extentSummary}</p><p>{extentTemplate}</p><p>Optional {optionalSummary}</p><p>Length {extentRows.length}</p></div>
}
`;
const expected=JSON.parse(readFileSync(join(here,'reference-frames.json'),'utf8'));
const actual=[];
for(const [arm,actions] of [['nested',['nested()','otherStep()','rootStep()','nested()','themeStep()','notificationStep()','appendExtent()','shrinkExtent()','addOptional()','omitOptional()']],['controls',['otherStep()','rootStep()']]]){
 const rt=new Runtime(parseProgram(source));
 for(const [i,action] of [null,...actions].entries()){
  const row={arm,i,action,frames:action===null?rt.step([]):rt.handler(parseStmts(action))};
  actual.push(row);console.log(JSON.stringify(row));
 }
}
assert.deepEqual(actual,expected);
console.log('PASS pinned RX record/list serialization observations',actual.length);
