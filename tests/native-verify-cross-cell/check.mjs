import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,read,workspace,writeHost} from '../../scripts/blood.mjs';
checkSetup();
const here=import.meta.dirname;
const entry=join(here,'app.rx');
const common=read(join(here,'../native-verify-owners/common.blood')).replace(/^namespace clots_app\n/,'');
const oracle=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts.map(h=>h.name),['save']);
const guard='if h.objects[dest].forecast.active {';
assert.equal(code.split(guard).length,2,'exact one staged dependency union branch');
const versions=process.argv[2]?[process.argv[2]]:['baseline','mutant'];
for(const version of versions){
  assert.ok(['baseline','mutant'].includes(version));
  const broken=version==='mutant';
  const out=mkdtempSync(join(tmpdir(),'clots-cross-cell-'));
  try{
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'cross-cell');
    mkdirSync(app);writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
    const source=broken?code.replace(guard,'if false {'):code;
    const proof=oracle.replace('EXPECT_MUTATION:bool = false','EXPECT_MUTATION:bool = '+broken);
    writeFileSync(join(app,'generated.blood'),source+'\n'+common+'\n'+proof);
    console.log('Running native cross-cell join',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
    assert.ifError(run.error);assert.equal(run.status,0,version);
    const passes=run.stdout.split('\n').filter(line=>line.startsWith('PASS cross-cell'));
    if(!broken){
      assert.equal(passes.length,6);
      assert.doesNotMatch(run.stdout,/WRONG|MUTANT/);
    }else{
      assert.match(run.stdout,/WRONG cross-cell one wait remains expected/);
      assert.match(run.stdout,/MUTANT cross-cell staged=true/);
      assert.ok(passes.length>=4,'two B-only and two committed-branch arms remain green');
    }
  }finally{rmSync(out,{recursive:true,force:true})}
}
