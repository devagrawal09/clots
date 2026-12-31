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
// The frontend must reject direct stale-own-source reads, while admitting
// the legal captured source read in a functional setter.
await assert.rejects(generate(join(import.meta.dirname,'invalid.rx')), /STALE_OWN_READ/);
const original='let v101 = fetch(mut app.heap, offset(app.root.s1, 0), true)\n                let v102 = snapshot_read(mut app, app.root.s1, false, false)?';
assert.equal(code.split(original).length,2,'mutation must target exactly one actual lowered scalar updater/capture pair');
const mutants={
  stale:original.replace('0), true)','0), false)'),
  eager:original.replace('app.root.s1, false, false','app.root.s1, true, false'),
};
const versions=process.argv[2]?[process.argv[2]]:['baseline','stale','eager'];
assert.ok(versions.every(v=>['baseline','stale','eager'].includes(v)));
for(const version of versions) {
  const out=mkdtempSync(join(tmpdir(),'clots-verify-writes-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'verify-writes');
    mkdirSync(app);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app').replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=version==='baseline'?code:code.replace(original,mutants[version]);
    const proof=oracle.replace('EXPECT_MUTATION: u8 = 0','EXPECT_MUTATION: u8 = '+(version==='stale'?1:version==='eager'?2:0));
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof);
    console.log('Running native writes',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:120000});
    process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'native proof');
    assert.match(run.stdout,/MODEL Proved:/);
    assert.match(run.stdout,version==='baseline'?/CONFORM Proved:/:/CONFORM Violated: .*conform\.drift/);
  } finally {rmSync(out,{recursive:true,force:true});}
}
