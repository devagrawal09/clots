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
assert.deepEqual(hosts.map(h=>h.name),['save']);
const guard='if h.changes[group].waiting != 0 {\n                let count = h.changes[group].passes.len()';
assert.equal(code.split(guard).length,2,'mutation must target one action publication barrier');
const versions=process.argv[2]?[process.argv[2]]:['baseline','mutant'];
assert.ok(versions.every(v=>['baseline','mutant'].includes(v)));
for (const version of versions) {
  const broken=version!=='baseline';
  const out=mkdtempSync(join(tmpdir(),'clots-verify-join-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'verify-join');
    mkdirSync(app); writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true).replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=broken?code.replace(guard,'if false {\n                let count = h.changes[group].passes.len()'):code;
    const proof=oracle.replace('EXPECT_MUTATION:bool = false','EXPECT_MUTATION:bool = '+broken);
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof);
    console.log('Running native joined action',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(run.stdout??''); process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'native proof');
    assert.match(run.stdout,/MODEL Proved:/);
    assert.match(run.stdout,broken?/CONFORM Violated: .*conform\.drift/:/CONFORM Proved:/);
  } finally { rmSync(out,{recursive:true,force:true}); }
}
