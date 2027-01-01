import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const mode=process.argv[2]??'native';
assert.ok(['native','baseline','seeded','unseeded','mutant-seed'].includes(mode));
const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0);
const frames=JSON.parse(ref.stdout);
assert.deepEqual(frames,JSON.parse(read(join(here,'reference-frames.json'))));
console.log('PASS pinned RX first-paint reference',frames.length);
if(mode!=='baseline'){
 for(const arm of ['dynamic','asyncseed','call','streamseed']){
   const entry=join(here,'refused',arm,'app.rx');
   const reason=arm==='streamseed'?/unsupported await-stream: requires a standing direct imported AsyncIterable/:/unsupported await-first-paint: requires a closed literal-based value expression; bindings and calls are not supported/;
   await assert.rejects(generate(entry),reason);
   console.log('PASS named default refusal',arm,reason.source);
 }
}
const baseline=JSON.parse(read(join(here,'baseline-mismatches.json')));
assert.equal(baseline.length,29);
const common=baseline.filter(x=>x.seed==='unseeded'||baseline.some(y=>y.seed==='unseeded'&&y.arm===x.arm&&y.i===x.i&&y.expected===x.expected&&y.actual===x.actual));
assert.equal(common.length,22);
const primary=s=>s.replace(/Probe .*?Direct .*?(?=Data )/,'');
assert.ok(common.every(x=>primary(x.expected)===primary(x.actual)), 'prior diagnostics must differ only in the separately observed probes');
checkSetup();
const mismatches=[];
const selected=mode==='mutant-seed'?['seeded']:['seeded','unseeded'].filter(s=>!['seeded','unseeded'].includes(mode)||s===mode);
let checkpointCount=0;
for(const seed of selected){
 const entry=join(here,'fixtures',seed,'app.rx');
 const {code,hosts}=await generate(entry);
 assert.deepEqual(hosts,[{name:'readData',params:['f64'],reply:'Result<f64, str>'}]);
 const out=mkdtempSync(join(tmpdir(),'clots-first-paint-verify-'));
 try{
   workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
   writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
   const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
   const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
   assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);
   const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
   const proof=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
   let generated=code;
   if(mode==='mutant-seed'){
     // Remove authored first value and its status together at the checked
     // question initializer; the actual request/reply path remains intact.
     const seedWrite=/^( +)put\(mut app\.heap, ([^,\n]+), 0, v\d+\)\n\1put\(mut app\.heap, \2, 0, number\(QUESTION_FIRST_PAINT\)\)$/gm;
     const hits=[...code.matchAll(seedWrite)];
     assert.equal(hits.length,1);
     const [whole,indent,source]=hits[0];
     generated=code.replace(whole,`${indent}put(mut app.heap, ${source}, 0, Value {})\n${indent}put(mut app.heap, ${source}, 0, number(QUESTION_PENDING))`);
   }
   writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
   console.log('BUILD',seed,code.length);
   build(out,'clots_app',binary);
   for(const arm of ['healthy-first','failure-first','supersession']){
     const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});
     console.log('ARM',seed,arm);
     process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
     assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
     const wanted=frames.filter(f=>f.seed===seed&&f.arm===arm);
     const raws=(run.stderr??'').split('\n').filter(l=>l.startsWith('FRAME ')).map(l=>l.split(' | '));
     assert.equal(raws.length,wanted.length);
     checkpointCount+=raws.length;
     for(const [i,[phase,...rest]] of raws.entries()){
       const requests=rest.pop();
       const expect=wanted[i].frames.at(-1).frame;
       const actual=rest.join('');
       assert.equal(requests,'requests='+wanted[i].pendingFlights.length);
       if(actual!==expect)mismatches.push({seed,arm,i,phase,expected:expect,actual});
     }
   }
 }finally{rmSync(out,{recursive:true,force:true})}
}
console.log('MISMATCHES',JSON.stringify(mismatches,null,2));
// The standing-question verdict slice closes the former 22 probe-only
// differences. Keep the old rows solely as historical baseline evidence.
const seedOmission=baseline.filter(x=>!common.includes(x));
assert.equal(seedOmission.length,7);
const expected=(mode==='baseline'?baseline:mode==='mutant-seed'?seedOmission:[]).filter(x=>selected.includes(x.seed));
assert.deepEqual(mismatches,expected);
assert.equal(checkpointCount,selected.length*27);
if(mode==='mutant-seed'){
 assert.equal(mismatches.length,7);
 console.log('PASS compiled seed omission reproduced seven exact first-value/initial-supersession discrepancies; standing verdict stays correct');
}else if(mode==='baseline'){
 console.log('OBSERVED exact baseline 7 seed-only discrepancies and 22 preexisting probe discrepancies');
}else{
 console.log('PASS first-paint full frames and request authority',checkpointCount);
}
