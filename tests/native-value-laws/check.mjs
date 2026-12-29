// Test the actual runtime emitted by the native generator, not a copied matcher.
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
const laws=read(join(here,'laws.blood')).replace(/^namespace clots_app\n/,'');
const old='if !used[j] && unchanged(h, old[j], h.objects[next.ref_id].fields[i].value) {';
assert.equal(code.split(old).length,2,'mutation must hit exactly one real matcher guard');
const modes=process.argv[2] ? [process.argv[2]] : ['baseline','mutant'];
for (const mode of modes) {
  assert.ok(['baseline','mutant'].includes(mode));
  const broken=mode==='mutant';
  const out=mkdtempSync(join(tmpdir(),'clots-value-laws-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'), binary=join(out,'value-laws');
    mkdirSync(app);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app').replace('deps: [','deps: [Dep { name: "verify" },'));
    const runtime=broken?code.replace(old,'if unchanged(h, old[j], h.objects[next.ref_id].fields[i].value) {'):code;
    const proof=broken?laws.replace('EXPECT_MUTATION: bool = false','EXPECT_MUTATION: bool = true'):laws;
    writeFileSync(join(app,'generated.blood'),runtime+'\n'+proof);
    build(out,'clots_app',binary);
    const run=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(run.stdout??''); process.stderr.write(run.stderr??'');
    assert.equal(run.status,0,run.error?.message??mode);
    assert.match(run.stdout,broken?/Finite occurrence law caught mutant/:/Finite occurrence law: 14641 pairs/);
    assert.match(run.stdout,broken?/Sampled occurrence law caught mutant:/ : /Sampled occurrence law: 500 accepted, 0 rejected/);
    if(!broken) assert.match(run.stdout,/Finite heap graph law: 4096 graphs\/root sets/);
  } finally { rmSync(out,{recursive:true,force:true}); }
}
