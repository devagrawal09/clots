import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname, mode=process.argv[2]??'native';
assert.ok(['--source-only','baseline','native','mutant-order','mutant-status'].includes(mode));
const expected=JSON.parse(read(join(here,'reference-frames.json')));
for(let pass=1;pass<=2;pass++){
 const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
 assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0,ref.stderr);
 assert.deepEqual(JSON.parse(ref.stdout),expected);
 console.log('PASS independent pinned RX mixed availability reference',pass,expected.length);
}
const entry=join(here,'app.rx');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts,[{name:'readData',params:[],reply:'Result<f64, str>'},{name:'readOther',params:[],reply:'Result<f64, str>'}]);
for(const [slot,site,saved] of [[4,1,[1,2,3]],[5,2,[1,3,2]],[6,3,[1,2,3]],[7,4,[1,2,3]],[8,5,[1,2,3]]]){
 const needle=`app.heap.objects[app.root.s${slot}.ref_id].memo = Callback { site: ${site}, saved: [${saved.map(v=>'app.root.s'+v).join(', ')}] }`;
 assert.equal(code.split(needle).length,2,'exact diagnostic root mapping');
}
console.log('PASS checked source admission and diagnostic binding map',code.length);
if(mode!=='--source-only'){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-sampled-left-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
  writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
  const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
  assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);
  const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
  const proof=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
  let generated=code;
  if(mode==='mutant-order'){
   // Restore the old tracked loading union and first-error accumulation
   // (including its late sampled-loading guard), instead of the first
   // lexical unavailability. Run all real typed events.
   const first='if h.availability.loading || h.availability.failure.ref_id != 0 { return }\n    if failure.ref_id != 0 { h.availability.failure = failure }\n    else if loading { h.availability.loading = true }';
   const prior='if h.availability.failure.ref_id == 0 && failure.ref_id != 0 { h.availability.failure = failure }\n    if loading && (h.tracking || h.availability.failure.ref_id == 0) { h.availability.loading = true }';
   assert.equal(code.split(first).length,2);generated=generated.replace(first,prior);
  }
  if(mode==='mutant-status'){
   // Keep value-version and speculative checks; omit only the ordinary
   // graph availability transition as an invalidation input.
   const status='if !speculative && at.index == 0 && (r.loading != o.loading || r.failure != o.failure.ref_id) { return true }';
   assert.equal(code.split(status).length,2);generated=generated.replace(status,'');
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
  build(out,'clots_app',binary);
  const mismatches=[],outsideScope=[];let frames=0;
  for(const [arm,phases] of Object.entries({
   'reject-first':['Initial','First','FirstTick','Second','RetryA','LandedA','SecondTick'],
   'pending-first':['Initial','First','FirstTick','Second','SecondTick','RetryB','LandedB','FinalTick'],
   'healthy-first':['Initial','First','FirstTick','Second','SecondTick'],
   'healthy-reverse':['Initial','First','FirstTick','Second','SecondTick'],
   'no-tick-healthy':['Initial','First','Second','SecondTick'],
   'no-tick-rejected-a':['Initial','First','Second','SecondTick'],
   'no-tick-rejected-b':['Initial','First','Second','SecondTick'],
   'caught-first-recover-a-then-b':['Initial','First','FirstTick','RetryA','LandedA','Second','SecondTick'],
  })){
   const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});
   console.log('ARM',arm);process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
   assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
   assert.ok(run.stderr.includes(`COMPLETE sampled-left ${arm}`));
   const actual=run.stderr.split('\n').filter(l=>l.startsWith('FRAME ')).map(l=>l.split(' | '));
   const edges=run.stderr.split('\n').filter(l=>l.startsWith('EDGE ')).map(l=>l.split(' | '));
   const statuses=run.stderr.split('\n').filter(l=>l.startsWith('STATUS '));
   const rows=expected.filter(r=>r.arm===arm);assert.equal(actual.length,rows.length);assert.equal(rows.length,phases.length);assert.equal(edges.length,5*rows.length);assert.equal(statuses.length,rows.length);
   if(arm==='reject-first'){const a0=statuses[0].match(/av=(\d+) aload=(\w+) aerror=(\d+)/),a1=statuses[1].match(/av=(\d+) aload=(\w+) aerror=(\d+)/);assert.ok(a0&&a1);assert.equal(a0[1],a1[1],'failure changed value version, not a status-only witness');assert.equal(a0[2],'true');assert.equal(a1[2],'false');assert.equal(a0[3],'0');assert.notEqual(a1[3],'0');}
   frames+=actual.length;
   for(const [i,fields] of actual.entries()){
    const [phase,tick,a,b,left,right,tracked,uncaught,trackedUncaught,requests]=fields;
    assert.equal(phase,'FRAME '+phases[i]);
    const ids=requests.match(/^a=(\d+) b=(\d+) revision=(\d+)$/);assert.ok(ids);
    assert.deepEqual(['a','b'].filter((n,j)=>ids[j+1]!=='0'),rows[i].held);
    const wanted=rows[i].frames.at(-1).frame;
    const control=tick+a+b, got=control+left+right+tracked+uncaught+trackedUncaught;
    if(arm==='caught-first-recover-a-then-b'&&phase==='FRAME LandedA'){
     // Independent prior ownership/publication discrepancy before B lands.
     // Retain exact raw reference and actual tuple; don't force lexical
     // agreement for dependents of a different observed A state.
     assert.equal(control,'Tick 1A 2B pending');
     assert.ok(wanted.startsWith('Tick 1A error A-errorB pending'));
     outsideScope.push({arm,i,phase,wanted,got});
    }else{
     assert.ok(wanted.startsWith(control),'Independent query/tick control mismatch '+arm+' '+phase);
     if(got!==wanted)mismatches.push({arm,i,phase,wanted,got});
    }
    // Directly observe no subscription to the sampled A. Tracked B can
    // legitimately be absent if an earlier lexical operand prevents a read;
    // preserve the raw counts instead of requiring an eager dependency.
    for(const [j,name] of ['sampledLeft','sampledRight','trackedLeft','uncaught','trackedUncaught'].entries()){
     const [tag,actualName,readTick,readA,readB,count]=edges[5*i+j];
     assert.equal(tag,'EDGE '+phases[i]);assert.equal(actualName,name);assert.equal(readTick,'tick=true');
     assert.match(readA,/^a=(true|false)$/);assert.match(readB,/^b=(true|false)$/);assert.match(count,/^count=\d+$/);
     if(['sampledLeft','sampledRight','uncaught'].includes(name))assert.equal(readA,'a=false','unexpected sampled subscription '+arm+' '+phase+' '+name);
    }
   }
  }
  assert.equal(outsideScope.length,1);
  console.log('OUTSIDE_SCOPE',JSON.stringify(outsideScope,null,2));
  console.log('MISMATCHES',JSON.stringify(mismatches,null,2));assert.equal(frames,44);
  if(mode==='baseline'||mode==='mutant-order'){
   assert.deepEqual(mismatches,JSON.parse(read(join(here,'baseline-mismatches.json'))));
   console.log(mode==='mutant-order'?'PASS compiled union-order mutation reproduced exact prior eleven comparable differences':'OBSERVED actual sampled-left mixed availability discrepancies',mismatches.length);
  }else if(mode==='mutant-status'){
   // A's initial rejection keeps the data value version unchanged. Without
   // ordinary availability invalidation, this correctly tracked memo misses
   // the error before any Tick or second result re-evaluates it.
   assert.ok(mismatches.some(r=>r.arm==='reject-first'&&r.i===1&&r.wanted.endsWith('trackedUncaught error A-error')&&r.got.endsWith('trackedUncaught pending')));
   assert.ok(mismatches.some(r=>r.arm==='no-tick-rejected-a'&&r.i===1&&r.wanted.endsWith('trackedUncaught error A-error')&&r.got.endsWith('trackedUncaught pending')));
   assert.ok(mismatches.every(r=>!['healthy-first','healthy-reverse','no-tick-healthy'].includes(r.arm)));
   assert.deepEqual(mismatches,JSON.parse(read(join(here,'status-mutant-mismatches.json'))));
   console.log('PASS compiled ordinary availability invalidation omission misses initial tracked A rejection with equal value version',mismatches.length);
  }else{assert.deepEqual(mismatches,[]);assert.deepEqual(outsideScope,JSON.parse(read(join(here,'comparable-diagnostic.json'))));console.log('PASS native sampled-left lexical availability comparable checkpoints',frames-outsideScope.length,'separate diagnostic',outsideScope.length);}
 }finally{rmSync(out,{recursive:true,force:true})}
}
