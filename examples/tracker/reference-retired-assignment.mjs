// Independent pinned RX interpreter over the real Tracker declarations and
// actions. The native UI is measured separately; this observes only values.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Runtime} from '../../frontend/upstream/ref/src/runtime.ts';
import {parseProgram,parseStmts} from '../../frontend/upstream/ref/src/parse.ts';
const here=import.meta.dirname;
const native=readFileSync(join(here,'tracker.rx'),'utf8');
assert.equal(native.split('\n  <box style={{h:').length,2);
for(const anchor of ['import { theme } from "clots"\n','import { assignIssue } from "./api"\n','await assignIssue(id)']){
 assert.equal(native.split(anchor).length,2);
}
// Replacing the native host boundary with the interpreter's synthetic flight
// does not change action bodies or the list updater.
const source=native.split('\n  <box style={{h:')[0].replace('import { theme } from "clots"\n','').replace('import { assignIssue } from "./api"\n','').replace('await assignIssue(id)','await fetch("assign:"+str(id))')+'\n  <div><p>Selected {selected}</p><p>Open {unassigned}</p><p>Pending {assigning}</p><p>Status {status}</p>{for issue in visible {<p>{issue.id}:{issue.assignee||"nobody"}</p>}}</div>\n}';
const actual=[];
const rt=new Runtime(parseProgram(source));
for(const [i,[kind,value]] of [['start'],['handler','selected:=1'],['handler','claim(1)'],['handler','remove(1)'],['handler','add()'],['land','sam'],['handler','claim(3)'],['land3','sam']].entries()){
 const frames=kind==='start'?rt.step([]):kind==='handler'?rt.handler(parseStmts(value)):rt.land(kind==='land'?'"assign:1"':'"assign:3"',value);
 const row=JSON.parse(JSON.stringify({i,kind,value,frames}));
 actual.push(row);console.log(JSON.stringify(row));
}
assert.deepEqual(actual,JSON.parse(readFileSync(join(here,'reference-retired-assignment.json'),'utf8')));
console.log('PASS pinned RX Tracker retired assignment observations',actual.length);
