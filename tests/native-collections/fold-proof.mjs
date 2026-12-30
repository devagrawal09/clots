import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,read,workspace} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const {code,hosts}=await generate(join(here,'fold-proof.rx'));
assert.equal(hosts.length,0);
const common=read(join(here,'../native-verify-owners/common.blood')).replace(/^namespace clots_app\n/,'');
const oracle=read(join(here,'fold-proof.blood')).replace(/^namespace clots_app\n/,'');
const guard='let v13 = plus(mut app.heap, v12, v10)\n            v7 = v13';
assert.equal(code.split(guard).length,2,'exact ordinary accumulator assignment');
if(process.argv.includes('--source-only')){console.log('PASS checked folded-list source and exact unique accumulator mutation');process.exit(0)}
checkSetup();
const versions=process.argv[2]?[process.argv[2]]:['baseline','mutant'];
for(const version of versions){
  assert.ok(['baseline','mutant'].includes(version));
  const broken=version==='mutant';
  const out=mkdtempSync(join(tmpdir(),'clots-fold-proof-'));
  try{
    workspace(out);
    const app=join(out,'apps/clots_app'),binary=join(out,'fold-proof');
    mkdirSync(app);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
    const source=broken?code.replace(guard,guard.replace('v7 = v13','let _ = v13')):code;
    const proof=oracle.replace('EXPECT_MUTATION:bool = false','EXPECT_MUTATION:bool = '+broken);
    writeFileSync(join(app,'generated.blood'),source+'\n'+common+'\n'+proof);
    build(out,'clots_app',binary);
    const r=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
    assert.ifError(r.error);assert.equal(r.status,0,version);
    if(broken){assert.match(r.stdout,/WRONG fold accumulator: expected Fold:423 observed Fold:4; flatMap control retained/)}
    else{assert.match(r.stdout,/PASS fold initial 423/);assert.match(r.stdout,/PASS fold independent nonempty seed update, empty extent, empty seed update/)}
  }finally{rmSync(out,{recursive:true,force:true})}
}
