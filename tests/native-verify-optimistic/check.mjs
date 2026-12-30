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
await assert.rejects(generate(join(import.meta.dirname,'invalid.rx')), /OPTIMISTIC_NO_QUESTION/);
const guard='if c.guessed { c.guess } else { c.value }';
assert.equal(code.split(guard).length,2,'mutation targets the real optimistic argument selection');
const rebase='let v100 = fetch(mut app.heap, offset(request.saved[0], 0), true)';
assert.equal(code.split(rebase).length,2,'mutation targets one real resumed truth updater argument');
const versions=process.argv[2]?[process.argv[2]]:['baseline','mutant','rebase'];
assert.ok(versions.every(v=>['baseline','mutant','rebase'].includes(v)));
for (const version of versions) {
  const broken=version!=='baseline';
  const out=mkdtempSync(join(tmpdir(),'clots-verify-optimistic-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'verify-optimistic');
    mkdirSync(app); writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true).replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=version==='mutant'?code.replace(guard,'c.next'):
      version==='rebase'?code.replace(rebase,rebase.replace('0), true)','0), false)')):code;
    const proof=oracle.replace('EXPECT_MUTATION:bool = false','EXPECT_MUTATION:bool = '+broken);
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof);
    console.log('Running native optimistic',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(run.stdout??''); process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'native proof');
    assert.match(run.stdout,/MODEL Proved:/);
    assert.match(run.stdout,broken?/CONFORM Violated: .*conform\.drift/:/CONFORM Proved:/);
  } finally { rmSync(out,{recursive:true,force:true}); }
}
