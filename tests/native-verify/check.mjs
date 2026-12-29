// Native verification only. Same real generator and Records as the app runner.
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
assert.deepEqual(hosts.map(h=>h.name),['readA','readB']);
const guards={
  stale:'if app.heap.objects[target.ref_id].ticket != id { return false }',
  method:'if request.method != reply_method(reply) { return false }',
};
for(const guard of Object.values(guards)) assert.equal(code.split(guard).length,2,'mutation must target exactly one actual engine guard');
const versions=process.argv[2]?[process.argv[2]]:['baseline','stale','method'];
assert.ok(versions.every(v=>['baseline','stale','method'].includes(v)), 'baseline, stale or method');

for (const version of versions) {
  const broken=version!=='baseline';
  const out=mkdtempSync(join(tmpdir(),'clots-verify-questions-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'verify-questions');
    mkdirSync(app); writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true).replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=broken?code.replace(guards[version],'// planted protocol bug'):code;
    const proof=oracle.replace('EXPECT_MUTATION: u8 = 0','EXPECT_MUTATION: u8 = '+(version==='stale'?1:version==='method'?2:0));
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof);
    console.log('Running native question',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(run.stdout??''); process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'native proof');
    assert.match(run.stdout,/MODEL Proved:/);
    assert.match(run.stdout,version==='stale'?/CONFORM Violated: .*conform\.drift/:version==='method'?/CONFORM Violated: .*conform\.accepted/:/CONFORM Proved:/);
  } finally { rmSync(out,{recursive:true,force:true}); }
}
