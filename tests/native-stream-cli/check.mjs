import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {generate} from '../../scripts/blood.mjs';
import {generateStreamApp} from '../../scripts/stream-build.mjs';

const root=join(import.meta.dirname,'../..');
const cli=join(root,'scripts/build-app.mjs');
const mode=process.argv[2];
assert.ok(['--current','--enabled'].includes(mode));
const todo=join(root,'examples/todo/todo.rx');
const local=join(root,'tests/native-stream-worker/app.rx');
const opencode=join(root,'examples/opencode/app.rx');
const run=(entry,flags=[])=>{
 const r=spawnSync(process.execPath,['--conditions=browser',cli,entry,'--print',...flags],{cwd:root,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
 assert.ifError(r.error);return r;
};
function success(r,code){assert.equal(r.status,0,r.stderr);assert.equal(r.stderr,'');assert.equal(r.stdout,code)}
function refused(r,match){assert.equal(r.status,1,r.stderr);assert.equal(r.stdout,'');assert.match(r.stderr,match)}
const ordinary=await generate(todo);
assert.equal(createHash('sha256').update(ordinary.code).digest('hex'),'cec8735012ef29bd2e91b079ea21dc95483c6f9de8285d5054efc68ba5164bd4');
success(run(todo),ordinary.code);
if(mode==='--current'){
 for(const app of [local,opencode])refused(run(app),/standing stream worker integration is not yet available/);
 refused(run(opencode,['--network']),/standing stream worker integration is not yet available/);
 console.log('PASS current named standing stream refusal; exact ordinary TODO source');
 process.exit(0);
}
const expectedLocal=await generateStreamApp(local);
success(run(local),expectedLocal.code);
assert.doesNotMatch(expectedLocal.code,/http\.HostLookup/);
const expectedNetwork=await generateStreamApp(opencode,{network:true});
refused(run(opencode),/network capability required; pass --network/);
success(run(opencode,['--network']),expectedNetwork.code);
assert.match(expectedNetwork.code,/http\.HostLookup/);
refused(run(todo,['--network']),/--network requires a standing stream app/);
refused(run(local,['--network']),/--network requires host-capabilities\.json network:true/);
refused(run(local,['--typo']),/unknown option --typo/);
refused(run(opencode,['--network','--network']),/duplicate option --network/);
// Actual build preflight refuses absent opt-in before Blood setup or output
// creation. This is not a native build and intentionally has no Blood tools.
const rejectedDir=mkdtempSync(join(tmpdir(),'clots-reject-build-'));
try {
 const output=join(rejectedDir,'must-not-exist');
 const env={...process.env};delete env.BLOOD_SRC;delete env.BLOOD_BIN;
 const r=spawnSync(process.execPath,['--conditions=browser',cli,opencode,output],{cwd:root,env,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
 assert.ifError(r.error);refused(r,/network capability required; pass --network/);
 assert.equal(existsSync(output),false);
}finally{rmSync(rejectedDir,{recursive:true,force:true})}


// Parse actual manifest in isolated synthetic fixture. Printing must not
// require author host source; docs use it to discover generated ABI.
const dir=mkdtempSync(join(tmpdir(),'clots-stream-cli-'));
try{
 const entry=join(dir,'app.rx');
 copyFileSync(local,entry);copyFileSync(join(root,'tests/native-stream-worker/api.d.rx'),join(dir,'api.d.rx'));
 success(run(entry),expectedLocal.code);
 for(const payload of ['{','{"network":"true"}','{"network":true,"extra":true}','{"network":false}']){
  writeFileSync(join(dir,'host-capabilities.json'),payload);
  refused(run(entry),/invalid host-capabilities\.json/);
 }
 writeFileSync(join(dir,'host-capabilities.json'),'{"network":true}');
 refused(run(entry),/network capability required; pass --network/);
 success(run(entry,['--network']),(await generateStreamApp(entry,{network:true})).code);
}finally{rmSync(dir,{recursive:true,force:true})}
console.log('PASS public stream CLI: generated launch source, declared+explicit network capability, ordinary byte identity and named negatives');
