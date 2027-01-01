import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const mode=process.argv[2]??'native';
assert.ok(['native','mutant-read','mutant-failure'].includes(mode));
const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0);
const frames=JSON.parse(ref.stdout);
assert.deepEqual(frames,JSON.parse(read(join(here,'reference-frames.json'))));
console.log('PASS pinned reference',frames.length);
checkSetup();
const mismatches=[];
for(const variant of mode==='mutant-failure'?['ordinary']:['ordinary','rearm']){
 const entry=join(here,variant==='rearm'?'rearm/app.rx':'app.rx');
 const {code,hosts}=await generate(entry);
 assert.deepEqual(hosts,[{name:'readData',params:['f64'],reply:'Result<f64, str>'}]);
 const out=mkdtempSync(join(tmpdir(),'clots-standing-verdict-'));
 try{
 workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
 writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
 const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
 const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
 const requests=read(join(root,'tests/native-first-paint/proof.blood'));
 assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);assert.equal(requests.split('fn observe(').length,2);
 const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0],requests.split('fn observe(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
 const proof=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
 let generated=code;
 if(mode==='mutant-read'){
   // Fault: treat the verdict as an ordinary value read. The status
   // writer and actual request/settlement path remain unchanged.
   const anchor=`priv fn read_question_verdict(mut h: Heap, target: Value) -> Value {
    let cell = h.objects[target.ref_id].fields[QUESTION_VERDICT_SLOT].value
    let value = fetch(mut h, offset(cell, 0), false)
    flag(truth(h, value))
}`;
   assert.equal(code.split(anchor).length,2);
   generated=code.replace(anchor,`priv fn read_question_verdict(mut h: Heap, target: Value) -> Value {
    let prior = h.pending_read
    h.pending_read = false
    let _ = fetch(mut h, offset(target, 0), false)
    let result = flag(h.pending_read)
    h.pending_read = prior || h.pending_read
    result
}`);
 }else if(mode==='mutant-failure'){
   // Fault: treat only successful host replies as verdict answers.
   const anchor='    write_question_verdict(mut app.heap, target, false, false)';
   assert.equal(code.split(anchor).length,2);
   generated=code.replace(anchor,'    if ok { write_question_verdict(mut app.heap, target, false, false) }');
 }
 writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
 build(out,'clots_app',binary);
 for(const arm of variant==='ordinary'?['held-superseded','failure-first','quiet-held']:['rearm']){
   const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});
   console.log('ARM',arm);process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
   assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
   const selected=frames.filter(r=>r.arm===arm).flatMap((r,i)=>arm==='quiet-held'&&i===3?
     // The pinned interpreter exposes one named current flight; native has
     // a physically outstanding replaced request with the same argument.
     // Both raw native frames compare against the same reference value,
     // with the extra physical request count separately observed.
     [{...r,physicalExtra:1},r]:[r]);
   const actual=[...(run.stderr??'').matchAll(/^FRAME (\w+) \| (.*?) \| requests=(\d+) id=(\d+) arg=(\S+) stale=(\d+)$/gm)];
   assert.equal(actual.length,selected.length);
   const edges=[...(run.stderr??'').matchAll(/^VERDICT_EDGE phase=(\w+) data=(\d+) status=(\d+) read=(\d+) index=(\d+)$/gm)];
   assert.equal(edges.length,actual.length);
   for(const [i,[,phase,data,status,read,index]] of edges.entries()){
     assert.equal(phase,actual[i][1]);assert.notEqual(data,status);assert.notEqual(status,'0');assert.equal(index,'0');
     assert.equal(read,mode==='mutant-read'?data:status);
   }
   for(const [i,[,phase,fields,count,id,arg,stale]] of actual.entries()){
      const want=selected[i].frames.at(-1).frame;
      const got=fields.split(' | ').join('');
      assert.equal(Number(count),selected[i].pending.length+(selected[i].physicalExtra??0));
      if(got!==want)mismatches.push({arm,i,phase,expected:want,actual:got});
   }
 }
 }finally{rmSync(out,{recursive:true,force:true})}
}
console.log('MISMATCHES',JSON.stringify(mismatches,null,2));
if(mode==='mutant-read'){
 const expected=JSON.parse(read(join(here,'baseline-mismatches.json')));
 assert.equal(expected.length,21);
 assert.deepEqual(mismatches,expected);
 console.log('PASS compiled ordinary value-edge fault reproduces all 21 exact prior mismatches');
}else if(mode==='mutant-failure'){
 assert.deepEqual(mismatches,[
  {arm:'held-superseded',i:6,phase:'ThirdFailed',expected:'Query 3Tick 1Direct falseMemo falseData error A',actual:'Query 3Tick 1Direct trueMemo trueData error A'},
  {arm:'held-superseded',i:12,phase:'FifthFailed',expected:'Query 5Tick 1Direct falseMemo falseData error B',actual:'Query 5Tick 1Direct trueMemo trueData error B'},
  {arm:'failure-first',i:1,phase:'FirstFailed',expected:'Query 1Tick 0Direct falseMemo falseData error A',actual:'Query 1Tick 0Direct pendingMemo pendingData error A'}
 ]);
 console.log('PASS compiled failure-answer omission exposes exact false pending verdicts on three rejected results');
}else{
 assert.deepEqual(mismatches,[]);
 console.log('PASS native standing question verdict, actual status edge and independent held value');
}
