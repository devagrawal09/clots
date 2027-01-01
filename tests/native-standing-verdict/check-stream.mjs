import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname;
const entry=join(here,'stream/app.rx');
const {code,hosts,streams}=await generate(entry);
assert.deepEqual(hosts,[]);
assert.deepEqual(streams,[{name:'feed',params:['f64'],item:'f64'}]);
const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'stream-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});
assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0);
const expected=JSON.parse(ref.stdout);
assert.deepEqual(expected,JSON.parse(read(join(here,'stream-frames.json'))));
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-stream-verdict-'));
try{
 workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);
 writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
 const events=read(join(root,'tests/native-backed-key-question/proof.blood'));
 const text=read(join(root,'tests/native-serialized-memo/proof.blood'));
 assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);
 const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
 const proof=read(join(here,'stream-proof.blood')).replace(/^namespace clots_app\n/,'');
 writeFileSync(join(app,'generated.blood'),code+'\n'+helpers+'\n'+proof);
 build(out,'clots_app',binary);
 const run=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});
 process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
 assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);
 const actual=[...(run.stderr??'').matchAll(/^STREAM_FRAME (\w+) \| (.*?) \| active=(\d+) id=(\d+)$/gm)];
 const want=expected.flatMap((r,i)=>i===3?[r,r]:[r]);
 assert.equal(actual.length,want.length);
 for(const [i,[,phase,fields,count,id]] of actual.entries()) {
   assert.equal(fields.split(' | ').join(''),want[i].frames.at(-1).frame);
   assert.equal(Number(count),phase==='Failed'?0:1);
 }
 assert.equal(actual[3][1],'SecondHeld');assert.equal(actual[4][1],'OldDenied');
 assert.match(run.stderr??'',/^STALE_STREAM id=1 accepted=false revision=\d+$/m);
 console.log('PASS native stream verdict',actual.length,'checkpoints including one independent canceled packet observation');
}finally{rmSync(out,{recursive:true,force:true})}
