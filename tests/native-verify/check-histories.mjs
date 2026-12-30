// Replay the actual App along all bounded maximal histories; no fake Snapshot.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read} from '../../scripts/blood.mjs';
checkSetup();
const entry=join(import.meta.dirname,'app.rx');
const {code,hosts}=await generate(entry);
const prior=read(join(import.meta.dirname,'proof.blood')).replace(/^namespace clots_app\n/,'').split('priv const EXPECT_MUTATION: u8 = 0');
assert.equal(prior.length,2,'re-use the exact existing model and SUT, not its main');
const history=read(join(import.meta.dirname,'histories.blood')).replace(/^namespace clots_app\n/,'');
assert.deepEqual(hosts.map(h=>h.name),['readA','readB']);
const guard='if request.method != reply_method(reply) { return false }';
assert.equal(code.split(guard).length,2);
const poison='if request.method != reply_method(reply) {\n            if request.target.ref_id != 0 { app.heap.objects[request.target.ref_id].ticket = 0 }\n            return false\n        }';
const versions=process.argv[2]?[process.argv[2]]:['baseline','poison'];
assert.ok(versions.every(v=>['baseline','poison'].includes(v)));
for(const version of versions) {
  const mutant=version==='poison';
  const out=mkdtempSync(join(tmpdir(),'clots-question-histories-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'question-histories');
    mkdirSync(app); writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true).replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=mutant?code.replace(guard,poison):code;
    const proof=history.replace('EXPECT_POISON:bool=false','EXPECT_POISON:bool='+mutant);
    writeFileSync(join(app,'generated.blood'),source+'\n'+prior[0]+'\n'+proof);
    console.log('Running native question history',version);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:300000});
    process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'history check');
    assert.match(run.stdout,/REPRESENTATIVE Proved/);
    assert.match(run.stdout,mutant?/HISTORY Violated at index/:/HISTORY complete finite event sequences/);
  } finally {rmSync(out,{recursive:true,force:true});}
}
