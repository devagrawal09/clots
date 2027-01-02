import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname,mode=process.argv[2]??'native';assert.ok(['--source-only','baseline','native','mutant-reader'].includes(mode));
const expected=JSON.parse(read(join(here,'held-frames.json')));
for(let pass=1;pass<=2;pass++){
 const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'held-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0,ref.stderr);assert.deepEqual(JSON.parse(ref.stdout),expected);console.log('PASS pinned RX held composite verdict reference',pass,expected.length);
}
let frames=0;const mismatches=[],controls=[];
for(const arm of mode==='mutant-reader'?['rearm','rearm-no-probe']:['transfer','rearm','rearm-no-probe']){
 const hasProbe=arm!=='rearm-no-probe';const entry=join(here,'held',arm,'app.rx'),{code,hosts}=await generate(entry);assert.deepEqual(hosts,[{name:'readData',params:['f64'],reply:'Result<f64, str>'}]);
 if(hasProbe){assert.equal(code.split('app.heap.objects[app.root.s3.ref_id].memo = Callback { site: 1, saved: [app.root.s2] }').length,2);assert.equal(code.split('app.heap.objects[app.root.s4.ref_id].memo = Callback { site: 2, saved: [app.root.s2] }').length,2);}
 console.log('PASS checked source held',arm,code.length);if(mode==='--source-only')continue;
 checkSetup();const out=mkdtempSync(join(tmpdir(),'clots-composite-held-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  const events=read(join(root,'tests/native-backed-key-question/proof.blood')),text=read(join(root,'tests/native-serialized-memo/proof.blood'));assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
  let proof=read(join(here,'held-proof.blood')).replace(/^namespace clots_app\n/,'');
  const observation=hasProbe?`let composite=value_at(w.r,text_handle(w.r,"Composite "))
    let named=value_at(w.r,text_handle(w.r,"Named "))
    std.sys.Stdio.eprintln("FRAME $phase | $quantity | $quote | $composite | $named | id=$id stale=$stale revision=\${app.revision}")
    let dataOwner=app.root.s2.ref_id
    let statusOwner=app.heap.objects[dataOwner].fields[QUESTION_VERDICT_SLOT].value.ref_id
    let reads=app.heap.objects[app.root.s3.ref_id].memo_reads
    let data=false
    let verdict=false
    let probe=false
    let ordinary=false
    for read in reads{if read.at.owner==dataOwner{data=true;if read.probe{probe=true}else{ordinary=true}};if read.at.owner==statusOwner{verdict=true}}
    std.sys.Stdio.eprintln("EDGE $phase | composite data=$data verdict=$verdict probe=$probe ordinary=$ordinary count=\${reads.len()}")`
  :`std.sys.Stdio.eprintln("FRAME $phase | $quantity | $quote | id=$id stale=$stale revision=\${app.revision}")`;
  assert.equal(proof.split('// PROBE_OBSERVATION').length,2);proof=proof.replace('// PROBE_OBSERVATION',observation);
  let generated=code;
  if(mode==='mutant-reader'){
   // Revert the ordinary-reader exclusion alone; the probe value and
   // invalidation still work. The rearmed child must no longer be allowed
   // to release an ordinary outside reader's hold on this mutant.
   const anchor='!read.latest && !read.draft && !read.probe { record_reader';
   assert.equal(code.split(anchor).length,2);generated=generated.replace(anchor,'!read.latest && !read.draft { record_reader');
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);build(out,'clots_app',binary);
  const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});console.log('ARM',arm);process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);assert.ok(run.stderr.includes(`COMPLETE held ${arm}`));
  const rows=expected.filter(r=>r.arm===arm);const actual=run.stderr.split('\n').filter(l=>l.startsWith('FRAME ')).map(l=>l.split(' | '));const edges=run.stderr.split('\n').filter(l=>l.startsWith('EDGE '));const phases=arm==='transfer'?['Initial','First','More','QuietTransfer','StaleIgnored','Final']:['Initial','First','More','Second','MoreAgain','Failed','Retry','Final'];assert.equal(actual.length,phases.length);assert.equal(rows.length,arm==='transfer'?5:8);assert.equal(edges.length,hasProbe?actual.length:0);frames+=actual.length;
  for(const [i,raw] of actual.entries()){
   const fields=[...raw],phase=fields.shift(),request=fields.pop();assert.equal(phase,'FRAME '+phases[i]);const ids=request.match(/^id=(\d+) stale=(\d+) revision=(\d+)$/);assert.ok(ids);
   const refIndex=arm==='transfer'&&i>=4?i-1:i,wanted=rows[refIndex].frames.at(-1).frame,got=fields.join(''),independent=fields.slice(0,2).join(''),row={arm,i,phase,reference:refIndex,wanted,got};
   if(arm==='transfer'&&phase==='FRAME StaleIgnored')assert.equal(actual[3].slice(1,-1).join(''),got,'stale response changed observed tuple');
   if(mode==='native'&&hasProbe)assert.ok(edges[i].includes('data=true verdict=false probe=true ordinary=false count=1'),'actual composite edge not a separate probe lane');
   if(!wanted.startsWith(independent)||(!hasProbe&&wanted!==got)||(hasProbe&&!wanted.endsWith(fields[3])))controls.push(row);else if(got!==wanted)mismatches.push(row);
  }
 }finally{rmSync(out,{recursive:true,force:true})}
}
if(mode!=='--source-only'){
 assert.equal(frames,mode==='mutant-reader'?16:22);console.log('CONTROL_DIFFERENCES',JSON.stringify(controls,null,2));console.log('PROBE_DIFFERENCES',JSON.stringify(mismatches,null,2));
 if(mode==='mutant-reader'){
  assert.ok(controls.some(r=>r.arm==='rearm'&&r.phase==='FRAME More'&&r.wanted.startsWith('Quantity 2Quote pending')&&r.got.startsWith('Quantity 1Quote 10')));
  assert.deepEqual(controls,JSON.parse(read(join(here,'mutant-reader-mismatches.json'))));assert.deepEqual(mismatches,[]);
  console.log('PASS compiled ordinary-reader regression defeats explicit rearm while independent no-probe control remains exact');
 }else if(mode==='baseline'){assert.deepEqual(controls,[]);assert.ok(mismatches.length>0);console.log('OBSERVED held composite probe baseline differences',mismatches.length);}else{assert.deepEqual(controls,[]);assert.deepEqual(mismatches,[]);console.log('PASS held composite probe 21 reference frames plus separate obsolete physical reply',frames);}
}
