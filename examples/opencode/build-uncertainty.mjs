import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,workspace} from '../../scripts/blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from '../../scripts/stream-build.mjs';
const mode=process.argv[2]??'all';assert.ok(['scope','scope-ack-first','scope-connect-first','alias','all','--source-only'].includes(mode));
const entry=join(import.meta.dirname,'app.rx');
const proof=['proof-loopback.blood','proof-uncertainty.blood'].map(f=>readFileSync(join(import.meta.dirname,f),'utf8').replace(/^namespace clots_app\n/,'')).join('\n');
const generated=await generateStreamApp(entry,{network:true});
assert.deepEqual(generated.streams,[{name:'events',params:['str','f64'],item:'EventsStreamItem'}]);
const old='clots.run_window(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const next='opencode_uncertainty(StreamWindow {app:App.new(),links,pool},app_catalog())?';
const main=streamMain({network:true});
assert.equal(main.split(old).length,2);
assert.match(main,/defer \{drain_stream_runtime\(pool,links,move thread\)\}/);
const out=mkdtempSync(join(tmpdir(),'clots-opencode-uncertainty-'));
try {
 const app=join(out,'apps/clots_app'),binary=join(out,'opencode-uncertainty');mkdirSync(app,{recursive:true});
 writeStreamHost(app,entry,generated);
 console.log('PASS source generation and actual authored host signatures, production startup/drain retained');
 if(mode!=='--source-only'){
   checkSetup();workspace(out);
   writeFileSync(join(app,'package.blood'),streamPackageFile({network:true}));
   writeFileSync(join(app,'generated.blood'),generated.code+'\n'+proof);
   writeFileSync(join(app,'main.blood'),main.replace(old,next));
   build(out,'clots_app',binary);
   if(mode.startsWith('scope')||mode==='all'){
     const orders=mode==='scope-ack-first'?['ack-first']:mode==='scope-connect-first'?['connect-first']:['ack-first','connect-first'];
     for(const order of orders){
     const r=spawnSync(process.execPath,[join(import.meta.dirname,'check-uncertainty.mjs'),binary,order],{cwd:out,stdio:'inherit',timeout:120000});
     assert.ifError(r.error);assert.equal(r.status,0);
     }
   }
   if(mode==='alias'||mode==='all'){
     const r=spawnSync(binary,['alias'],{cwd:out,encoding:'utf8',timeout:30000});
     process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
     assert.ifError(r.error);assert.equal(r.status,0);assert.match(r.stdout,/NATIVE_OPENCODE_ALIAS_OK/);
   }
 }
}finally{rmSync(out,{recursive:true,force:true})}
