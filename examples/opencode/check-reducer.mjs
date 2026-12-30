import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read} from '../../scripts/blood.mjs';
const entry=join(import.meta.dirname,'check-reducer.rx');
const {code,hosts,streams}=await generate(entry);
assert.deepEqual(hosts,[]);
assert.equal(streams,undefined); // ordinary generation omits stream metadata
if(process.argv.includes('--source-only')){console.log('PASS actual typed reducer source');process.exit(0)}
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-opencode-model-'));
try{
 const app=join(out,'apps/clots_app'),binary=join(out,'opencode-model');
 workspace(out);mkdirSync(app);
 writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
 writeFileSync(join(app,'generated.blood'),code+'\n'+read(join(import.meta.dirname,'check-reducer.blood')).replace(/^namespace clots_app\n/,''));
 build(out,'clots_app',binary);
 const r=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});
 process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
 assert.ifError(r.error);assert.equal(r.status,0);
 assert.match(r.stdout,/NATIVE_OPENCODE_REDUCER_OK/);
}finally{rmSync(out,{recursive:true,force:true})}
