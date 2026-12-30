import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,read,workspace,writeHost} from '../../scripts/blood.mjs';
const entry=join(import.meta.dirname,'app.rx');
const {code,hosts,streams}=await generate(entry);
assert.deepEqual(hosts,[{name:'ping',params:['f64'],reply:'Result<f64, str>'}]);
assert.deepEqual(streams,[{name:'feed',params:['str'],item:'FeedStreamItem'}]);
const guard='if app.streams[i].next != seq { return false }';
assert.equal(code.split(guard).length,2,'actual stream sequence validation');
if(process.argv.includes('--source-only')) {
  console.log('PASS source stream, typed metadata and exact unique sequence guard');
  process.exit(0);
}
checkSetup();
const proof=read(join(import.meta.dirname,'proof.blood')).replace(/^namespace clots_app\n/,'');
const versions=process.argv[2]?[process.argv[2]]:['baseline','mutant'];
for(const version of versions) {
  assert.ok(['baseline','mutant'].includes(version));
  const broken=version==='mutant';
  const out=mkdtempSync(join(tmpdir(),'clots-standing-stream-'));
  try {
    workspace(out);
    const app=join(out,'apps/clots_app'),binary=join(out,'standing-stream');
    mkdirSync(app);
    writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
    const source=broken?code.replace(guard,'let _ = seq'):code;
    writeFileSync(join(app,'generated.blood'),source+'\n'+proof.replace('EXPECT_MUTATION:bool = false','EXPECT_MUTATION:bool = '+broken));
    build(out,'clots_app',binary);
    const result=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:60000});
    process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
    assert.ifError(result.error);assert.equal(result.status,0,version);
    if(broken)assert.match(result.stdout,/WRONG stream duplicate: accepted Data:99:bad and journal entry/);
    else {
      assert.match(result.stdout,/NATIVE_STANDING_STREAM_OK/);
      assert.equal(result.stdout.match(/^CHECKPOINT /gm)?.length,36);
    }
  } finally {rmSync(out,{recursive:true,force:true})}
}
