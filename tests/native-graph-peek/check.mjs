import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const core=['peek-tick','tracked','peek-only','peek-tick-no-catch'];
const extra=['healthy-first','memo-consumer','nested-left-first','nested-right-first'];
const mixedArms=['tracked-left','sampled-left','unconsumed'];
const arms=[...core,...extra,...mixedArms,'peek-seeded'];
const selected=process.argv[2]??'all';
assert.ok(['all','extra','core','mixed','mutant-loading','mutant-late'].includes(selected)||arms.includes(selected));
const expected=[...JSON.parse(read(join(here,'reference-frames.json'))),...JSON.parse(read(join(here,'extra-reference-frames.json'))),...JSON.parse(read(join(here,'mixed-reference-frames.json')))];
const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
process.stdout.write(ref.stdout??''); process.stderr.write(ref.stderr??'');
assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0);
const refExtra=spawnSync(process.execPath,['--conditions=browser',join(here,'extra-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
process.stdout.write(refExtra.stdout??'');process.stderr.write(refExtra.stderr??'');
assert.ifError(refExtra.error);assert.equal(refExtra.signal,null);assert.equal(refExtra.status,0);
const refMixed=spawnSync(process.execPath,['--conditions=browser',join(here,'mixed-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
process.stdout.write(refMixed.stdout??'');process.stderr.write(refMixed.stderr??'');
assert.ifError(refMixed.error);assert.equal(refMixed.signal,null);assert.equal(refMixed.status,0);
checkSetup();
let failures=0;
for(const arm of selected==='all'?[...core,...extra,'tracked-left','sampled-left','unconsumed','peek-seeded']:selected==='extra'?extra:selected==='core'?core:selected==='mixed'?mixedArms:selected==='mutant-loading'?['peek-tick']:selected==='mutant-late'?['tracked-left']:[selected]){
 const entry=join(here,'fixtures',arm,'app.rx');
 const out=mkdtempSync(join(tmpdir(),'clots-graph-peek-'));
 console.log('ARM',arm);
 try{
  const {code,hosts}=await generate(entry);
  const mixed=arm==='tracked-left'||arm==='sampled-left';
  const nested=arm.startsWith('nested-')||mixed;
  assert.deepEqual(hosts,[{name:'readData',params:[],reply:'Result<f64, str>'},...(nested?[{name:'readOther',params:[],reply:'Result<f64, str>'}]:[])]);
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
  writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
  const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
  assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);
  const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
  const proof=read(join(here,nested?'nested-proof.blood':'proof.blood')).replace(/^namespace clots_app\n/,'');
  let generated=code;
  const guard='if h.availability.loading || h.availability.failure.ref_id != 0 { return }';
  if(selected.startsWith('mutant-')){
   assert.equal(generated.split(guard).length,2);
   generated=generated.replace(guard,selected==='mutant-loading'
    ?'if loading && !h.tracking { return }\n    '+guard
    :'if loading && !h.tracking && h.availability.failure.ref_id != 0 { h.availability = GraphAvailability { loading: true }; return }\n    '+guard);
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
  build(out,'clots_app',binary);
  const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});
  process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
  assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
  const actual=((run.stdout??'')+(run.stderr??'')).split('\n').filter(l=>l.startsWith('FRAME ')).map(l=>l.split(' | '));
  const wanted=expected.filter(r=>r.arm===arm).map(r=>r.frames.at(-1).frame);
  assert.equal(actual.length,wanted.length);assert.equal(wanted.length,mixed?11:nested?10:6);
  const mismatches=[];
  for(let i=0;i<wanted.length;i++){
   const [phase,tick,data,...restFields]=actual[i];
   const requests=restFields.pop();
   const other=nested?restFields.shift():'';
   const sample=restFields.join('');
   assert.equal(phase, 'FRAME '+(mixed?['Initial','First','WhileOtherHeld','Second','Tick','Held','Landed','TickAgain','OtherHeld','OtherLanded','FinalTick']:nested?['Initial','First','Second','Tick','Held','Landed','TickAgain','OtherHeld','OtherLanded','FinalTick']:['Initial','Rejected','Tick','Held','Landed','TickAgain'])[i]);
   assert.equal(requests,'requests='+(mixed?[2,1,1,0,0,1,0,0,1,0,0]:nested?[2,1,0,0,1,0,0,1,0,0]:[1,0,0,1,0,0])[i]);
   assert.ok(wanted[i].startsWith(tick), 'wrong independent tick');
   const rest=wanted[i].slice(tick.length);
   if(!rest.startsWith(data+other)){mismatches.push({i,kind:'data-control',want:wanted[i],actual:tick+data+other+sample});continue}
   if(rest.slice((data+other).length)!==sample)mismatches.push({i,kind:'sample',want:wanted[i],actual:tick+data+other+sample});
  }
  console.log(JSON.stringify({arm,mismatches}));
  if(selected==='mutant-loading'){
   assert.deepEqual(mismatches,[
    {i:0,kind:'sample',want:'Tick 0Data pendingSample pending',actual:'Tick 0Data pendingSample undefined'},
    {i:1,kind:'sample',want:'Tick 0Data error ASample pending',actual:'Tick 0Data error ASample undefined'},
   ]);
   console.log('PASS compiled sampled-loading omission reproduced exact pending-to-undefined defect');
  }else if(selected==='mutant-late'){
   assert.deepEqual(mismatches,[
    {i:1,kind:'sample',want:'Tick 0Data error AOther pendingSample A',actual:'Tick 0Data error AOther pendingSample pending'},
    {i:2,kind:'sample',want:'Tick 1Data error AOther pendingSample A',actual:'Tick 1Data error AOther pendingSample pending'},
    {i:3,kind:'sample',want:'Tick 1Data error AOther error BSample A',actual:'Tick 1Data error AOther error BSample pending'},
   ]);
   console.log('PASS compiled late sampled-loading mutation reproduced exact caught-error masking');
  }else if(mismatches.length)failures++;else console.log('PASS native graph peek',arm);
 }catch(error){failures++;console.error('INCOMPLETE',arm,error.message)}
 finally{rmSync(out,{recursive:true,force:true})}
}
if(failures)process.exitCode=1;
