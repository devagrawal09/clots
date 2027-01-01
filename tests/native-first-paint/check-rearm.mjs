import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const entry=join(here,'fixtures/rearm/app.rx');
const {code,hosts}=await generate(entry);
assert.deepEqual(hosts,[{name:'readData',params:['f64'],reply:'Result<f64, str>'}]);
const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'rearm-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0);
const frames=JSON.parse(ref.stdout);
assert.deepEqual(frames,JSON.parse(read(join(here,'rearm-frames.json'))));
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-first-paint-rearm-'));
try{
 workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
 writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
 const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
 const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
 const requests=read(join(here,'proof.blood'));
 assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);assert.equal(requests.split('fn observe(').length,2);
 const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0],requests.split('fn observe(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
 const proof=read(join(here,'rearm-proof.blood')).replace(/^namespace clots_app\n/,'');
 writeFileSync(join(app,'generated.blood'),code+'\n'+helpers+'\n'+proof);
 build(out,'clots_app',binary);
 const run=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});
 process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
 assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
 const actual=[...(run.stderr??'').matchAll(/^REARM_FRAME (\w+) \| ([^\n]+) \| ([^\n]+) \| requests=(\d+) id=(\d+) stale=(\d+)$/gm)];
 assert.equal(actual.length,frames.length);
 for(const [i,[,phase,query,view,count,id,stale]] of actual.entries()){
   assert.equal(Number(count),frames[i].pending.length);assert.equal(query+view,frames[i].frames.at(-1).frame);
 }
 assert.match(run.stderr??'',/^STALE_REPLY id=1 accepted=false/m);
 assert.match(run.stderr??'',/PASS explicit loading rearm retained seeded child/);
 console.log('PASS explicit seeded rearm',actual.length);
}finally{rmSync(out,{recursive:true,force:true})}
