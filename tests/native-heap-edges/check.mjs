import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read} from '../../scripts/blood.mjs';
checkSetup();
const here=import.meta.dirname;
const {code,hosts}=await generate(join(here,'app.rx'));
assert.deepEqual(hosts,[]);
const driver=read(join(here,'edges.blood')).replace(/^namespace clots_app\n/,'');
const target='mark(mut h, c.next.ref_id)';
assert.equal(code.split(target).length,2,'exact actual draft traversal edge');
for(const mode of process.argv[2]?[process.argv[2]]:['baseline','mutant']){
  assert.ok(['baseline','mutant'].includes(mode));
  const broken=mode==='mutant';
  const out=mkdtempSync(join(tmpdir(),'clots-heap-edges-'));
  try{
    workspace(out);
    const app=join(out,'apps/clots_app'),binary=join(out,'heap-edges');
    mkdirSync(app);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
    const src=broken?code.replace(target,'// planted omitted draft reference'):code;
    const check=broken?driver.replace('EXPECT_GC_MUTANT:bool=false','EXPECT_GC_MUTANT:bool=true'):driver;
    writeFileSync(join(app,'generated.blood'),src+'\n'+check);
    build(out,'clots_app',binary);
    const r=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
    assert.ifError(r.error);assert.equal(r.status,0,mode);
    assert.match(r.stdout,broken?/HEAP_EDGE_VIOLATION 1\nCaught actual draft reference omission/:/16 independent heap edge cases passed/);
  }finally{rmSync(out,{recursive:true,force:true})}
}
