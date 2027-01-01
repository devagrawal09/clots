import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const entry=join(here,'fixtures/composite/app.rx');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts,[{name:'readRows',params:[],reply:'Result<Vec<ReadRowsResultItem>, str>'}]);
const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'composite-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0);
const frames=JSON.parse(ref.stdout);
assert.deepEqual(frames,JSON.parse(read(join(here,'composite-frames.json'))));
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-first-paint-list-'));
try{
 workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
 writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
 const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
 assert.equal(events.split('fn owner(').length,2);
 const helpers=events.split('fn owner(')[0].replace(/^namespace clots_app\n/,'');
 const proof=read(join(here,'composite-proof.blood')).replace(/^namespace clots_app\n/,'');
 writeFileSync(join(app,'generated.blood'),code+'\n'+helpers+'\n'+proof);
 build(out,'clots_app',binary);
 const run=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});
 process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
 assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
 const actual=[...(run.stderr??'').matchAll(/^COMPOSITE_FRAME (\w+) requests=(\d+)\n([\s\S]*?)^FRAME_END$/gm)];
 assert.equal(actual.length,frames.length);
 for(const [i,[,phase,pending,lines]] of actual.entries()){
  assert.equal(Number(pending),frames[i].pending);
  assert.equal(lines.trim().split('\n').join(''),frames[i].frames.at(-1).frame);
 }
 assert.match(run.stderr??'',/PASS keyed first-paint rows kept/);
 console.log('PASS keyed aggregate first-paint candidate',actual.length);
}finally{rmSync(out,{recursive:true,force:true})}
