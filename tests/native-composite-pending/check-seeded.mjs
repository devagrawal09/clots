import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname,mode=process.argv[2]??'native';assert.ok(['--source-only','baseline','native','mutant-seed-hold'].includes(mode));const expected=JSON.parse(read(join(here,'seeded-frames.json')));
for(let pass=1;pass<=2;pass++){const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'seeded-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0,ref.stderr);assert.deepEqual(JSON.parse(ref.stdout),expected);console.log('PASS pinned RX seeded composite reference',pass,expected.length);}
const controls=[],mismatches=[];let frames=0;
for(const arm of ['probe','no-probe']){
 const probe=arm==='probe',entry=join(here,'seeded',arm,'app.rx'),{code,hosts}=await generate(entry);assert.deepEqual(hosts,[{name:'readData',params:['f64'],reply:'Result<f64, str>'}]);assert.equal(code.split('app.heap.objects[app.root.s3.ref_id].memo = Callback { site: 1, saved: [app.root.s2] }').length,2);console.log('PASS checked seeded source',arm,code.length);if(mode==='--source-only')continue;
 checkSetup();const out=mkdtempSync(join(tmpdir(),'clots-composite-seeded-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  const events=read(join(root,'tests/native-backed-key-question/proof.blood')),text=read(join(root,'tests/native-serialized-memo/proof.blood'));assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
  let proof=read(join(here,'seeded-proof.blood')).replace(/^namespace clots_app\n/,'');assert.equal(proof.split('// PROBE_OBSERVATION').length,2);
  proof=proof.replace('// PROBE_OBSERVATION',probe?`let composite=value_at(w.r,text_handle(w.r,"Composite "))
    let named=value_at(w.r,text_handle(w.r,"Named "))
    let derivedProbe=value_at(w.r,text_handle(w.r,"DerivedProbe "))
    std.sys.Stdio.eprintln("FRAME $phase | $quantity | $quote | $derived | $composite | $named | $derivedProbe | id=$id stale=$stale revision=\${app.revision}")`:`std.sys.Stdio.eprintln("FRAME $phase | $quantity | $quote | $derived | id=$id stale=$stale revision=\${app.revision}")`);
  let generated=code;
  if(mode==='mutant-seed-hold'){
   const anchor='app.heap.objects[target.ref_id].seed_held = change != 0 && first_paint';assert.equal(code.split(anchor).length,2);generated=generated.replace(anchor,'app.heap.objects[target.ref_id].seed_held = false');
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);build(out,'clots_app',binary);
  const run=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});console.log('ARM',arm);process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);assert.match(run.stderr,/COMPLETE seeded/);assert.match(run.stderr,/STALE id=\d+ accepted=false/);
  const statuses=run.stderr.split('\n').filter(l=>l.startsWith('STATUS '));const rows=expected.filter(r=>r.arm===arm),phases=['Initial','SeedHeld','StaleIgnored','EqualAccepted','AnsweredHeld','Final'],actual=run.stderr.split('\n').filter(l=>l.startsWith('FRAME ')).map(l=>l.split(' | '));assert.equal(actual.length,6);assert.equal(rows.length,5);assert.equal(statuses.length,6);frames+=actual.length;
  if(mode==='native'||mode==='mutant-seed-hold')for(const [i,status] of statuses.entries()){
   const held=mode==='native'&&(i===1||i===2);assert.ok(status.endsWith(`seedHeld=${held} derivedSeedHeld=${held}`),`wrong observed seed hold ${arm} ${phases[i]}`);
  }
  for(const [i,raw] of actual.entries()){
   const fields=[...raw],phase=fields.shift(),req=fields.pop();assert.equal(phase,'FRAME '+phases[i]);assert.match(req,/^id=\d+ stale=\d+ revision=\d+$/);
   const wanted=rows[i>=2?i-1:i].frames.at(-1).frame,got=fields.join(''),independent=fields.slice(0,3).join(''),row={arm,i,phase,wanted,got};
   if(phase==='FRAME StaleIgnored')assert.equal(actual[1].slice(1,-1).join(''),got);
   if(!wanted.startsWith(independent)||(!probe&&wanted!==got)||(probe&&!wanted.includes(fields[4])))controls.push(row);else if(got!==wanted)mismatches.push(row);
  }
 }finally{rmSync(out,{recursive:true,force:true})}
}
if(mode!=='--source-only'){
 assert.equal(frames,12);console.log('CONTROL_DIFFERENCES',JSON.stringify(controls,null,2));console.log('PROBE_DIFFERENCES',JSON.stringify(mismatches,null,2));assert.deepEqual(controls,[]);
 if(mode==='baseline'){assert.ok(mismatches.length>0);console.log('OBSERVED seeded composite discrepancies',mismatches.length);}else if(mode==='mutant-seed-hold'){assert.deepEqual(mismatches,JSON.parse(read(join(here,'seed-hold-mismatches.json'))));console.log('PASS compiled omission of observed first-paint hold exact two frames');}else{assert.deepEqual(mismatches,[]);console.log('PASS seeded composite 10 independent + 2 physical obsolete checkpoints',frames);}
}
