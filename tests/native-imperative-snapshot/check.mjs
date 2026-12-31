import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const mode=process.argv[2]??'native';
assert.ok(['--source-only','baseline','expanded-baseline','boundary-baseline','mutant-read','native','control'].includes(mode));
const entry=join(here,'app.rx');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts,[{name:'ping',params:['f64'],reply:'Result<f64, str>'},{name:'readNotebook',params:[],reply:'Result<f64, str>'}]);
await assert.rejects(generate(join(here,'invalid-uncaught.rx')),/UNCAUGHT_ACTION_FAILURE/);
console.log('PASS checked ordinary imperative read and catch source; named uncaught action refusal',code.length);
if(mode==='baseline'){
 // Source symptom only; native witness below is mandatory.
 assert.ok(code.includes('"Value "'));
 assert.ok(!code.includes('"Caught "'));
 console.log('OBSERVED prior source omits ordinary catch body');
}
const reference=spawnSync(process.execPath,['--experimental-strip-types',join(here,'reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
process.stdout.write(reference.stdout??'');process.stderr.write(reference.stderr??'');
assert.ifError(reference.error);assert.equal(reference.signal,null);assert.equal(reference.status,0);assert.match(reference.stdout,/PASS pinned RX imperative snapshot observations 49/);
if(mode!=='--source-only'){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-imperative-snapshot-'));
 try{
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
  if(mode==='mutant-read'){
   // Preserve the typed failure row and latest path, but disable failure
   // transfer for an ordinary snapshot in the actual compiled helper.
   const anchor='if failure.ref_id != 0 { fail SnapshotFailure { reason: failure } }';
   assert.equal(generated.split(anchor).length,2);
   generated=generated.replace(anchor,'if failure.ref_id != 0 && latest { fail SnapshotFailure { reason: failure } }');
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+helpers+'\n'+proof);
  build(out,'clots_app',binary);
  for(const arm of mode==='control'?['control']:(mode==='baseline'||mode==='mutant-read')?['control','failure']:mode==='boundary-baseline'?['control','plain','effect']:mode==='expanded-baseline'?['control','expression','failure','nearest','argument','after-await']:['control','expression','failure','nearest','argument','after-await','plain','effect','probes']){
   const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});
   process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
   assert.ifError(run.error);assert.equal(run.signal,null);
   const raw=(run.stdout??'')+(run.stderr??'');
   if((mode==='baseline'||mode==='expanded-baseline'||mode==='mutant-read')&&arm==='failure'){
    assert.equal(run.status,101);
    assert.match(raw,/^CHECKPOINT Failed revision=/m);
    assert.match(raw,/^CHECKPOINT InspectFailed revision=.*requests=0$/m);
    assert.match(raw,/^Status Value undefined$/m);
    assert.match(raw,/^WRONG_SUCCESS_BRANCH failed question retained; success path ran; catch did not$/m);
    assert.doesNotMatch(raw,/PASS native imperative snapshot failure/);
    console.log(mode==='mutant-read'?'PASS compiled ordinary snapshot failure-transfer deletion exposed wrong success path':'PASS prior actual semantic red (not compile/refusal): failure snapshot executed success branch');
   }else if(mode==='boundary-baseline'&&['plain','effect'].includes(arm)){
    assert.equal(run.status,101);
    assert.match(raw,new RegExp('^UNCAUGHT_INPUT arm='+arm+' requests=0 revision=','m'));
    assert.match(raw,/assertion_failed.*unhandled_snapshot/);
    assert.doesNotMatch(raw,/^UNCAUGHT_ACTUAL/m);
    console.log('PASS observed prior native uncaught invocation trap',arm);
   }else if(mode==='expanded-baseline'&&['nearest','argument','after-await'].includes(arm)){
    assert.equal(run.status,101);
    if(arm==='nearest')assert.match(raw,/^NEAREST_ACTUAL Ledger 101101 \| Branch Wrong null$/m);
    if(arm==='argument')assert.match(raw,/^ARGUMENT_REQUEST method=ping site=[1-9]\d* count=1$/m);
    if(arm==='after-await')assert.match(raw,/^AFTER_AWAIT_ACTUAL Branch Wrong undefined$/m);
    assert.doesNotMatch(raw,new RegExp('PASS native imperative snapshot '+arm));
    console.log('PASS prior actual semantic red for',arm);
   }else{
    assert.equal(run.status,0);assert.match(raw,new RegExp('PASS native imperative snapshot '+arm));
   }
  }
 }finally{rmSync(out,{recursive:true,force:true})}
}
