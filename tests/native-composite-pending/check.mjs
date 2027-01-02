import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname, mode=process.argv[2]??'native';
assert.ok(['--source-only','baseline','native','mutant-initial','mutant-edge'].includes(mode));
const expected=JSON.parse(read(join(here,'reference-frames.json')));
for(let pass=1;pass<=2;pass++){
 const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
 assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0,ref.stderr);assert.deepEqual(JSON.parse(ref.stdout),expected);
 console.log('PASS independent pinned RX composite pending reference',pass,expected.length);
}
const normalPhases=['Initial','InitialTick','First','FirstTick','Retry','RetryTick','Final','FinalTick'];
const failedPhases=normalPhases.filter(x=>x!=='InitialTick');
const quotePhases=['Initial','First','More','HeldTick','Failed','Retry','RetryTick','Recovered','MoreAgain','Final','FinalTick'];
let frames=0;
const mismatches=[],controls=[];
for(const arm of ['composite','outer','quote-probe','quote-no-probe']){
 const quote=arm.startsWith('quote'), hasProbe=arm!=='quote-no-probe';
 const entry=join(here,'fixtures',arm,'app.rx');const {code,hosts}=await generate(entry);
 assert.deepEqual(hosts,[{name:'readData',params:quote?['f64']:[],reply:'Result<f64, str>'}]);
 if(!quote)assert.equal(code.split('app.heap.objects[app.root.s3.ref_id].memo = Callback { site: 1, saved: [app.root.s1, app.root.s2] }').length,2);
 if(arm==='quote-probe')assert.equal(code.split('app.heap.objects[app.root.s4.ref_id].memo = Callback { site: 1, saved: [app.root.s2, app.root.s3] }').length,2);
 console.log('PASS actual checked source',arm,code.length);
 if(mode==='--source-only')continue;
 checkSetup();const out=mkdtempSync(join(tmpdir(),'clots-composite-pending-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
  writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
  const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
  assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);
  const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
  let proof=read(join(here,quote?'quote-proof.blood':'minimal-proof.blood')).replace(/^namespace clots_app\n/,'');
  if(quote){
   // Only the test observer differs: both generated apps are real checked
   // sources. The no-probe control never acquires a probe subscription.
   const observation=hasProbe?`let badge=value_at(w.r,text_handle(w.r,"Badge "))
    std.sys.Stdio.eprintln("FRAME $phase | $quantity | $tick | $quote | $badge | id=$id revision=\${app.revision}")
    let dataOwner=app.root.s3.ref_id
    let statusOwner=app.heap.objects[dataOwner].fields[QUESTION_VERDICT_SLOT].value.ref_id
    let reads=app.heap.objects[app.root.s4.ref_id].memo_reads
    let dataRead=false
    let statusRead=false
    let probeData=false
    let ordinaryData=false
    for read in reads{if read.at.owner==dataOwner{dataRead=true;if read.probe{probeData=true}else{ordinaryData=true}};if read.at.owner==statusOwner{statusRead=true}}
    std.sys.Stdio.eprintln("EDGE $phase | data=$dataRead | verdict=$statusRead | probe=$probeData | ordinary=$ordinaryData | count=\${reads.len()}")`
   :`std.sys.Stdio.eprintln("FRAME $phase | $quantity | $tick | $quote | id=$id revision=\${app.revision}")`;
   assert.equal(proof.split('// PROBE_OBSERVATION').length,2);proof=proof.replace('// PROBE_OBSERVATION',observation);
  }
  let generated=code;
  if(mode==='mutant-initial'){
   // Keep the new probe dependency, but regress both ways the first
   // unavailable value is represented: captured node loading and the
   // lexical Pending result. Waiting/held verdict transitions remain.
   const source='h.probe.pending = h.probe.pending || loading || waiting';
   assert.equal(code.split(source).length,2);generated=generated.replace(source,'h.probe.pending = h.probe.pending || waiting');
   const value='flag(app.heap.probe.pending || app.heap.availability.loading)';
   assert.equal(generated.includes(value),arm==='composite'||arm==='quote-probe');generated=generated.replaceAll(value,'flag(app.heap.probe.pending)');
  }else if(mode==='mutant-edge'){
   // Capture the correct verdict now, but omit the enclosing probe's
   // subscription when a sampled read disabled ordinary tracking.
   const edge='    h.probe.subscribe\n}';assert.equal(code.split(edge).length,2);generated=generated.replace(edge,'    false\n}');
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);build(out,'clots_app',binary);
  for(const [sequence,phases] of quote?[['quote',quotePhases]]:[['minimal',normalPhases],['first-failure',failedPhases]]){
   const run=spawnSync(binary,quote?[]:[sequence],{cwd:out,encoding:'utf8',timeout:30000});
   console.log('ARM',arm,sequence);process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
   assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
   assert.ok(run.stderr.includes(quote?'COMPLETE quote':`COMPLETE composite pending ${sequence}`));
   const actual=run.stderr.split('\n').filter(l=>l.startsWith('FRAME ')).map(l=>l.split(' | '));
   const edges=run.stderr.split('\n').filter(l=>l.startsWith('EDGE '));
   const rows=expected.filter(r=>r.arm===arm&&r.sequence===sequence);assert.equal(actual.length,rows.length);assert.equal(rows.length,phases.length);assert.equal(edges.length,hasProbe?rows.length:0);
   frames+=actual.length;
   for(const [i,fields] of actual.entries()){
    const phase=fields.shift(), request=fields.pop();assert.equal(phase,'FRAME '+phases[i]);
    const ids=request.match(/^id=(\d+) revision=(\d+)$/);assert.ok(ids);assert.equal(ids[1]!=='0',rows[i].holding);
    const wanted=rows[i].frames.at(-1).frame, got=fields.join('');
    const independent=fields.slice(0,quote?3:2).join('');
    if(hasProbe){
     const edge=edges[i];assert.equal(edge.split(' | ')[0],'EDGE '+phases[i]);
     assert.ok(edge.includes('verdict=false')&&edge.includes('ordinary=false'),'probe cannot become ordinary data observer');
     if(['native','mutant-initial','mutant-edge'].includes(mode)){const sampled=arm==='outer'||mode==='mutant-edge';assert.ok(edge.includes(sampled?'data=false':'data=true')&&edge.includes(sampled?'probe=false':'probe=true'),'expected sampled vs probe edge');}
    }
    const row={arm,sequence,i,phase,wanted,got};
    if(!wanted.startsWith(independent)||(!hasProbe&&wanted!==got))controls.push(row);
    else if(got!==wanted)mismatches.push(row);
   }
  }
 }finally{rmSync(out,{recursive:true,force:true})}
}
if(mode!=='--source-only'){
 console.log('CONTROL_DIFFERENCES',JSON.stringify(controls,null,2));
 console.log('PROBE_DIFFERENCES',JSON.stringify(mismatches,null,2));assert.equal(frames,52);
 if(mode==='baseline'){
  // Do not mislabel an unrelated ownership/read discrepancy as a probe bug.
  assert.deepEqual(controls,[]);assert.ok(mismatches.length>0,'No actual probe discrepancy');
  console.log('OBSERVED actual probe discrepancies',mismatches.length,'of',frames);
 }else if(mode==='mutant-initial'||mode==='mutant-edge'){
  assert.deepEqual(controls,[]);
  assert.deepEqual(mismatches,JSON.parse(read(join(here,mode+'-mismatches.json'))));
  console.log('PASS compiled composite '+mode+' exact semantic differences',mismatches.length,'of',frames);
 }else{assert.deepEqual(controls,[]);assert.deepEqual(mismatches,[]);console.log('PASS all actual composite pending checkpoints',frames);}
}
