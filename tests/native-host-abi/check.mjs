import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,read,workspace,writeHost} from '../../scripts/blood.mjs';

checkSetup();
const mutant = process.argv[2] === '--mutant';
assert.ok(process.argv.length === 2 || (mutant && process.argv.length === 3));
const here = import.meta.dirname;
const entry = join(here,'app.rx');
const {code,hosts} = await generate(entry);
assert.deepEqual(hosts.map(h => h.name), ['mirror','ping']);
assert.deepEqual(hosts.find(h => h.name === 'mirror'), {
  name:'mirror',params:['MirrorArg1','f64','Option<str>'],reply:'Result<MirrorResult, str>'
});
const out = mkdtempSync(join(tmpdir(),'clots-host-abi-'));
try {
  workspace(out);
  const app = join(out,'apps/clots_app'), binary = join(out,'probe');
  mkdirSync(app);
  const bad = join(out,'app.rx');
  writeFileSync(join(out,'host.blood'),'pub struct Host {}');
  assert.throws(() => writeHost(app,bad,hosts),/expected pub fn Host\.mirror/);
  writeFileSync(join(out,'host.blood'),read(join(here,'host.blood')).replace('salt: f64','salt: bool'));
  assert.throws(() => writeHost(app,bad,hosts),/expected pub fn Host\.mirror/);
  writeFileSync(join(out,'host.blood'),read(join(here,'host.blood')).replace('Host.mirror','Host.inspect'));
  assert.throws(() => writeHost(app,bad,hosts),/expected pub fn Host\.mirror/);
  writeHost(app,entry,hosts);
  let generated = code;
  if (mutant) {
    // Disposable generated-code mutation: corrupt the output string encoder,
    // not the production generator, oracle, host, or RX app.
    const target = /(priv fn host_encode_\d+\(mut h: Heap, v: str\) -> Value \{\s*)string_value\(mut h, v\)/g;
    const hits = [...generated.matchAll(target)];
    assert.equal(hits.length,1,'expected exactly one generated scalar string encoder');
    generated = generated.replace(target,'$1string_value(mut h, "mutated")');
  }
  writeFileSync(join(app,'generated.blood'),generated+'\n'+read(join(here,'main.blood')).replace(/^namespace clots_app\n/,''));
  writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  build(out,'clots_app',binary);
  const run = spawnSync(binary,[],{cwd:out,env:{...process.env,HOME:out},encoding:'utf8',timeout:30000});
  process.stdout.write(run.stdout??''); process.stderr.write(run.stderr??'');
  assert.ifError(run.error);
  if (mutant) {
    assert.ok(run.status !== 0 || run.signal, 'mutant survived');
    assert.match(run.stdout,/ABI_WORKER_DRAINED/);
    assert.match(run.stdout,/VERIFY_ENCODE_MISMATCH: name:reply-β/);
    assert.doesNotMatch(run.stdout,/PASS generated host ABI/);
    console.log('PASS mutation caught: generated string encoder changed');
  } else {
    assert.equal(run.status,0);
    assert.match(run.stdout,/PASS generated host ABI/);
  }
} finally {rmSync(out,{recursive:true,force:true});}
