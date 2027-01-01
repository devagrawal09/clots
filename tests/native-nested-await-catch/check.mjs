import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const mode=process.argv[2]??'native';
assert.ok(['native','mutant-tail'].includes(mode));
const entry=join(here,'app.rx');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts,[{name:'ping',params:['f64'],reply:'Result<f64, str>'},{name:'readA',params:[],reply:'Result<f64, str>'},{name:'readB',params:[],reply:'Result<f64, str>'}]);
const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0);
const frames=JSON.parse(ref.stdout);
assert.deepEqual(frames,JSON.parse(read(join(here,'reference-frames.json'))));
console.log('PASS exact source and reference',code.length,frames.length);
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-nested-await-catch-'));
try {
 workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
 writeHost(app,entry,hosts);
 writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
 const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
 const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
 assert.equal(events.split('fn owner(').length,2);
 assert.equal(text.split('fn handles(').length,2);
 const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
 const proof=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
 let generated=code;
 if(mode==='mutant-tail'){
   // Fault: resume a nested catch's second await, select its enclosing
   // catch, but fail to transfer out of the exhausted continuation.
   // Mutate the actual generated resume arm, not the RX source or oracle.
   const split='priv fn resume_action(mut app: App, request: Request, ok: bool, answer: Value) {';
   const parts=code.split(split);
   assert.equal(parts.length,2);
   const [before,active]=parts;
   const start=active.indexOf('\n    1 => {');
   const end=active.indexOf('\n    2 => {',start);
   assert.ok(start>=0&&end>start);
   const arm=active.slice(start,end);
   const anchor='                break\n            } }';
   assert.match(arm,/catch \{ SnapshotFailure \{reason\} => \{/);
   assert.equal(arm.split(anchor).length,2);
   generated=before+split+active.slice(0,start)+arm.replace(anchor,'            } }')+active.slice(end);
 }
 writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
 build(out,'clots_app',binary);
 for(const arm of ['first-healthy','second-healthy','both-fail']){
   const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});
   process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
   assert.ifError(run.error);assert.equal(run.signal,null);
   console.log('NATIVE_EXIT',arm,run.status);
   const raw=run.stderr??'';
   const samples=[...raw.matchAll(/^CHECKPOINT .* revision=\d+ requests=\d+\n([^\n]+)$/gm)].map(m=>m[1].split(' | ').join(''));
   const expected=frames.filter(f=>f.arm===arm).flatMap(f=>f.frames.map(x=>x.frame));
   if(mode==='mutant-tail'&&arm==='both-fail'){
     assert.equal(run.status,101);
     assert.equal(samples.length,expected.length);
     assert.deepEqual(samples.slice(0,-1),expected.slice(0,-1));
     assert.equal(samples.at(-1),'Ledger 2100111Inner AOuter BData error AOther error B');
     assert.match(raw,/^FRAME_MISMATCH Final /m);
     assert.doesNotMatch(raw,/PASS native nested catch both-fail/);
     console.log('PASS compiled nested catch transfer deletion duplicates the ordinary tail');
   }else{
     assert.equal(run.status,0);
     assert.match(raw,new RegExp('PASS native nested catch '+arm));
     assert.deepEqual(samples,expected);
   }
 }
}finally{rmSync(out,{recursive:true,force:true})}
