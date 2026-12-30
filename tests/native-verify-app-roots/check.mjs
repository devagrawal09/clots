import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read} from '../../scripts/blood.mjs';
checkSetup();
const entry=join(import.meta.dirname,'app.rx');
const oracle=read(join(import.meta.dirname,'proof.blood')).replace(/^namespace clots_app\n/,'');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts,[{name:'save',params:['f64'],reply:'Result<f64, str>'}]);
const target='for local in request.saved { app.heap.roots.push(local.ref_id) }';
assert.equal(code.split(target).length,2,'mutation target must be exactly one actual root enumerator');
// Supplementary source scope evidence: actual local record allocated in
// action and stored as first saved variable; only one scalar host arg.
assert.equal([...code.matchAll(/suspend_action\(mut app, \d+, "save", \[(v\d+)\], \[(v\d+), \1, app\.root\.s1, app\.root\.s2\]\)/g)].length,2);
const versions=process.argv[2]?[process.argv[2]]:['baseline','mutant'];
assert.ok(process.argv.length<=3&&versions.every(v=>['baseline','mutant'].includes(v)));
for(const version of versions){
  const broken=version==='mutant';
  const out=mkdtempSync(join(tmpdir(),'clots-app-roots-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'roots');
    mkdirSync(app); writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
    const generated=broken?code.replace(target,'// deliberately omitted request continuation roots'):code;
    const proof=oracle.replace('EXPECT_MUTATION: bool = false','EXPECT_MUTATION: bool = '+broken);
    writeFileSync(join(app,'generated.blood'),generated+'\n'+proof);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
    assert.ifError(run.error);
    assert.equal(run.status,0,'native program must reach expected semantic terminal');
    if(broken){
      assert.match(run.stdout,/CAPTURE before delivery:.*free-reuses=[1-9]\d* a-vacant-at-start=true/);
      assert.match(run.stdout,/ROOT_CAPTURE_MISMATCH expected=\[A:local-1:second-1:ok:10\] actual=\[A:.*:ok:10\]/);
      assert.doesNotMatch(run.stdout,/PASS actual App/);
    }else{
      assert.equal([...run.stdout.matchAll(/CAPTURE history passed/g)].length,4);
      assert.match(run.stdout,/PASS actual App continuation and cleanup capture roots/);
      assert.doesNotMatch(run.stdout,/ROOT_CAPTURE_MISMATCH/);
    }
  }finally{rmSync(out,{recursive:true,force:true})}
}
