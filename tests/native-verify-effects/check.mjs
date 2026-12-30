// Generated native App and Records model conformance; no web runtime.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read} from '../../scripts/blood.mjs';
checkSetup();
const entry=join(import.meta.dirname,'app.rx');
const oracle=read(join(import.meta.dirname,'proof.blood')).replace(/^namespace clots_app\n/,'');
const {code,hosts}=await generate(entry);
assert.equal(hosts.length,0);
const original='if live[i].cleanup.site != 0 { let _ = apply_job(mut app, live[i].cleanup) }';
assert.equal(code.split(original).length,2,'mutation must target the actual cleanup before reapply');
const versions=process.argv[2]?[process.argv[2]]:['baseline','mutant'];
assert.ok(versions.every(v=>['baseline','mutant'].includes(v)));
for(const version of versions) {
  const out=mkdtempSync(join(tmpdir(),'clots-verify-effects-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'verify-effects');
    mkdirSync(app);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app').replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=version==='baseline'?code:code.replace(original,'// planted missing cleanup before reapply');
    const proof=oracle.replace('EXPECT_MUTATION:bool = false','EXPECT_MUTATION:bool = '+(version!=='baseline'));
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof);
    console.log('Running native effect lifecycle',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:120000});
    process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'native proof');
    assert.match(run.stdout,/MODEL Proved:/);
    assert.match(run.stdout,version==='baseline'?/CONFORM Proved:/:/CONFORM Violated: .*conform\.drift/);
  } finally {rmSync(out,{recursive:true,force:true});}
}
