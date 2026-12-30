// Native verification only. Same real generator and Records as the app runner.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read} from '../../scripts/blood.mjs';
checkSetup();
const arm=process.argv[2]??'inner';
assert.ok(['inner','outer','mutant'].includes(arm));
const entry=join(import.meta.dirname,arm==='outer'?'outer.rx':'app.rx');
const oracle=read(join(import.meta.dirname,'proof.blood')).replace(/^namespace clots_app\n/,'');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts.map(h=>h.name),['read']);
const guard='let fallback_4 = app.heap.failure.ref_id != 0';
if (arm!=='outer') assert.equal(code.split(guard).length,2,'mutation targets the exact nested catcher (not the outer catcher)');
const broken=arm==='mutant';
{
  const out=mkdtempSync(join(tmpdir(),'clots-verify-boundaries-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'verify-boundaries');
    mkdirSync(app); writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true).replace('deps: [','deps: [Dep { name: "verify" },'));
    const source=broken?code.replace(guard,'let fallback_4 = false'):code;
    const proof=oracle.replace('INNER: bool = true','INNER: bool = '+(arm!=='outer'))
      .replace('EXPECT_MUTATION:bool = false','EXPECT_MUTATION:bool = '+broken);
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof);
    console.log('Running native boundaries',arm);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(run.stdout??''); process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??'native proof');
    assert.match(run.stdout,/MODEL Proved:/);
    assert.match(run.stdout,broken?/CONFORM Violated: .*conform\.drift/:/CONFORM Proved:/);
  } finally { rmSync(out,{recursive:true,force:true}); }
}
