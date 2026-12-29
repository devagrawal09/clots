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
const original='priv fn memo_changed(mut app: App, source: Value) -> bool {\n    for i in 0..app.heap.objects[source.ref_id].memo_reads.len() {\n        let read = app.heap.objects[source.ref_id].memo_reads[i]\n        if latest_input_changed(mut app, read, false) { return true }\n    }\n    false\n}';
assert.equal(code.split(original).length,2,'mutation must target exactly one real validation function');
const mutants={
  stale:original.replace('if latest_input_changed(mut app, read, false) { return true }','if latest_input_changed(mut app, read, false) { return false }'),
  eager:original.replace('    false\n}','    true\n}'),
};
const versions=process.argv[2]?[process.argv[2]]:['baseline','stale','eager'];
assert.ok(versions.every(v=>['baseline','stale','eager'].includes(v)));
for(const version of versions) {
  const out=mkdtempSync(join(tmpdir(),'clots-verify-memo-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'verify-memo');
    mkdirSync(app);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app').replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=version==='baseline'?code:code.replace(original,mutants[version]);
    const proof=oracle.replace('EXPECT_MUTATION: u8 = 0','EXPECT_MUTATION: u8 = '+(version==='stale'?1:version==='eager'?2:0));
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof);
    console.log('Running native memo',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:120000});
    process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'native proof');
    assert.match(run.stdout,/MODEL Proved:/);
    assert.match(run.stdout,version==='baseline'?/CONFORM Proved:/:/CONFORM Violated: .*conform\.drift/);
  } finally {rmSync(out,{recursive:true,force:true});}
}
