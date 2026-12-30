import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,workspace} from '../../scripts/blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from '../../scripts/stream-build.mjs';
const entry=join(import.meta.dirname,'app.rx'), proof=readFileSync(join(import.meta.dirname,'proof.blood'),'utf8').replace(/^namespace clots_app\n/,'');
const generated=await generateStreamApp(entry);
assert.deepEqual(generated.hosts,[{name:'ping',params:['f64'],reply:'Result<f64, str>'}]);
assert.deepEqual(generated.streams,[{name:'feed',params:['str'],item:'FeedStreamItem'},{name:'other',params:['str'],item:'OtherStreamItem'}]);
const plain=await generate(entry);
assert.ok(!plain.code.includes('pub struct StreamWindow'));
assert.ok(!plain.code.includes('pub linear struct FeedStreamSink'));
assert.ok(generated.code.includes('pub linear struct FeedStreamSink'));
assert.ok(generated.code.includes('pub linear struct OtherStreamSink'));
assert.ok(!generated.code.includes('http.HostLookup'));
const network=await generateStreamApp(entry,{network:true});
for(const f of ['run_host','host_worker','start_mailbox','run_stream','stream_worker','open_stream_slot','start_pool']){
 const head=network.code.match(new RegExp('fn '+f+'\\([^{}]*?(?=\\{|$)'))?.[0];
 // needs { ... } is the first left brace, so assert complete capability
 // declaration with anchored signature separately.
 assert.ok(head?.includes('needs'),f);
 assert.match(network.code,new RegExp('fn '+f+'[^{}]*?needs\\s*\\{[^}]*http\\.HostLookup'),f);
}
assert.match(streamMain({network:true}),/std\.sys\.Net\.Live.*http\.LiteralLookup/);
assert.doesNotMatch(streamMain(),/http\.LiteralLookup/);
assert.match(streamPackageFile({network:true}),/name: "http"/);
assert.doesNotMatch(streamPackageFile(),/name: "http"/);
assert.match(streamMain(),/defer \{drain_stream_runtime\(pool,links,move thread\)\}/);
assert.doesNotMatch(streamMain(),/defer \{drain_pool\(pool\);drain_host/);
const shutdown=generated.code.match(/pub fn drain_stream_runtime[\s\S]*?\n\}/)?.[0];
assert.ok(shutdown,'combined runtime drain');
assert.equal(shutdown.match(/5_000_000_000u64/g)?.length,1,'one combined monotonic budget');
assert.match(shutdown,/close_runtime_inputs\(pool,links\)[\s\S]*finish_pool_slots\(slots,deadline\)[\s\S]*remaining_shutdown\(deadline\)/);
const closeGuard='ports.jobs.close() // combined ordinary input';
assert.equal(generated.code.split(closeGuard).length,2,'exact ordinary-input-close mutation target');
const guard='if a.finished && a.retired {a.release()}';
assert.equal(generated.code.split(guard).length,2);
const sourceDir=mkdtempSync(join(tmpdir(),'clots-stream-source-'));
try{
 writeStreamHost(sourceDir,entry,generated);
 // Actual authored signature validation refuses wrong method type. Source
 // fixture mutation only, no fake host acceptance.
 const fixture=join(sourceDir,'app.rx');
 writeFileSync(join(sourceDir,'host.blood'),readFileSync(join(import.meta.dirname,'host.blood'),'utf8').replace('mut out:FeedStreamSink','mut out:OtherStreamSink'));
 assert.throws(()=>writeStreamHost(sourceDir,fixture,generated),/expected pub fn produce_feed/);
 const only=join(sourceDir,'stream-only.rx');
 writeFileSync(join(sourceDir,'stream-api.d.rx'),'export pure fn feed(key:string):AsyncIterable<number>\n');
 writeFileSync(only,'import {feed} from "./stream-api"\nexport default component App(){source item:number = await* feed("A");<box>{errored fallback(e){<text value={e.message}/>} {{loading fallback {<text value="loading"/>} {<text value={str(item)}/>}}}}</box>}\n');
 const single=await generateStreamApp(only);
 assert.deepEqual(single.hosts,[]);
 assert.deepEqual(single.streams,[{name:'feed',params:['str'],item:'f64'}]);
 assert.match(single.code,/pub struct Host \{\}/);
 assert.match(single.code,/pub struct StreamWindow/);
 writeFileSync(join(sourceDir,'host.blood'),'namespace clots_app\npub struct HostLaunch {}\npub fn capture_launch()->HostLaunch {HostLaunch {}}\npub fn produce_feed(launch:HostLaunch,key:str,mut out:FeedStreamSink,cancel:std.tasks.CancelSource)->Result<(),str>{.Ok(())}\n');
 // Stream-only entry still needs an authored producer and generated empty Host.
 const hostDest=join(sourceDir,'host-out');mkdirSync(hostDest);
 writeStreamHost(hostDest,only,single);
 assert.match(readFileSync(join(hostDest,'open-host.blood'),'utf8'),/Host \{\}/);

}finally{rmSync(sourceDir,{recursive:true,force:true})}
console.log('PASS source worker typed sinks and network capability opt-in, exact producer signature negative, independent direct App source');
if(process.argv.includes('--source-only'))process.exit(0);
checkSetup();
for(const mode of process.argv[2]?[process.argv[2]]:['baseline','mutant','shutdown','shutdown-mutant']){
 assert.ok(['baseline','mutant','shutdown','shutdown-mutant'].includes(mode));
 const mutant=mode==='mutant',shutdown=mode==='shutdown'?1:mode==='shutdown-mutant'?2:0,out=mkdtempSync(join(tmpdir(),'clots-stream-worker-'));
 try{
  workspace(out); const app=join(out,'apps/clots_app'),binary=join(out,'stream-worker');mkdirSync(app);
  writeStreamHost(app,entry,generated);
  writeFileSync(join(app,'package.blood'),streamPackageFile());
  const code=mutant?generated.code.replace(guard,'if a.finished {a.release()}'):shutdown===2?generated.code.replace(closeGuard,'let _=ports.jobs.is_closed()'):generated.code;
  writeFileSync(join(app,'generated.blood'),code+'\n'+proof.replace('EXPECT_REAP_MUTATION:bool = false','EXPECT_REAP_MUTATION:bool = '+mutant).replace('SHUTDOWN_CASE:u64 = 0','SHUTDOWN_CASE:u64 = '+shutdown));
  build(out,'clots_app',binary);
  const r=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});
  process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');assert.ifError(r.error);assert.equal(r.status,0);
  assert.match(r.stdout,mutant?/WRONG reap-done: authoritative peer queued item and terminal lost/:shutdown===1?/PASS combined close: all actual inputs closed before any shutdown wait/:shutdown===2?/WRONG shutdown-close: every stream input closed but ordinary input remained open/:/NATIVE_STREAM_WORKER_OK/);
 }finally{rmSync(out,{recursive:true,force:true})}
}
