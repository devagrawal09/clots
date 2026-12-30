import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,workspace} from '../../scripts/blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from '../../scripts/stream-build.mjs';
const entry=join(import.meta.dirname,'app.rx');
const proof=readFileSync(join(import.meta.dirname,'proof-loopback.blood'),'utf8').replace(/^namespace clots_app\n/,'');
const generated=await generateStreamApp(entry,{network:true});
assert.deepEqual(generated.streams,[{name:'events',params:['str','f64'],item:'EventsStreamItem'}]);
const old='clots.run_window(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const next='opencode_replay(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const main=streamMain({network:true});
assert.equal(main.split(old).length,2,'exact production entry point');
assert.match(main,/defer \{drain_stream_runtime\(pool,links,move thread\)\}/);
const out=mkdtempSync(join(tmpdir(),'clots-opencode-loopback-'));
try {
  const app=join(out,'apps/clots_app'),binary=join(out,'opencode-replay');mkdirSync(app,{recursive:true});
  writeStreamHost(app,entry,generated);
  console.log('PASS checked stream and exact authored host signatures; production startup and combined shutdown unchanged');
  if(!process.argv.includes('--source-only')){
    checkSetup();workspace(out);
    writeFileSync(join(app,'package.blood'),streamPackageFile({network:true}));
    writeFileSync(join(app,'generated.blood'),generated.code+'\n'+proof);
    writeFileSync(join(app,'main.blood'),main.replace(old,next));
    build(out,'clots_app',binary);
    const mode=process.argv[2]??'all';
    assert.ok(['all','main','loss','invalid','picker'].includes(mode));
    const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-loopback.mjs'),binary,mode],{cwd:out,stdio:'inherit',timeout:420000});
    assert.ifError(r.error);assert.equal(r.status,0);
  }
}finally{rmSync(out,{recursive:true,force:true})}
