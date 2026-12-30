// Actual public build command and startup/shutdown, no visible window or server.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkSetup,root} from '../../scripts/blood.mjs';

const mode=process.argv[2];
assert.ok(['local','network','notes'].includes(mode),'usage: check-build.mjs local|network|notes');
checkSetup();
const network=mode==='network',notes=mode==='notes';
const entry=join(root,network?'examples/opencode/app.rx':notes?'examples/notes/app.rx':'tests/native-stream-worker/app.rx');
const temp=mkdtempSync(join(tmpdir(),'clots-public-stream-build-'));
const out=join(temp,'out'),home=join(temp,'home');
mkdirSync(home);
const env={...process.env,HOME:home,USERPROFILE:home};
try {
 const args=['--conditions=browser',join(root,'scripts/build-app.mjs'),entry,out,...(network?['--network']:[])];
 const built=spawnSync(process.execPath,args,{cwd:root,env,encoding:'utf8',timeout:600000,maxBuffer:12*1024*1024});
 process.stdout.write(built.stdout??'');process.stderr.write(built.stderr??'');
 assert.ifError(built.error);assert.equal(built.status,0,'actual public command');
 const generated=join(out,'apps/clots_app');
 const main=readFileSync(join(generated,'main.blood'),'utf8'),manifest=readFileSync(join(generated,'package.blood'),'utf8');
 const code=readFileSync(join(generated,'generated.blood'),'utf8');
 if(notes){
  assert.match(main,/clots\.run_window\(MailboxWindow/);
  assert.match(main,/defer \{ drain_host\(links, move thread\); close_mailbox\(links\) \}/);
  assert.match(code,/pub struct MailboxWindow/);
  assert.doesNotMatch(code,/pub struct StreamWindow/);
 }else{
  assert.match(main,/clots\.run_window\(StreamWindow/);
  assert.match(main,/defer \{drain_stream_runtime\(pool,links,move thread\)\}/);
  assert.match(code,/pub struct StreamWindow/);
 }
 if(network){
  assert.match(main,/std\.sys\.Net\.Live.*http\.LiteralLookup/);
  assert.match(manifest,/\.Net/);assert.match(manifest,/name: "http"/);
 } else {
  assert.doesNotMatch(main,/std\.sys\.Net\.Live|http\.LiteralLookup/);
  assert.doesNotMatch(manifest,/\.Net|name: "http"/);
 }
 const binary=join(out,'app');assert.ok(existsSync(binary));
 // The actual entry creates/drains its worker runtime before returning help.
 // No opening a real window, connecting or issuing a command is required.
 const help=spawnSync(binary,['check','--help'],{cwd:out,env,encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
 process.stdout.write(help.stdout??'');process.stderr.write(help.stderr??'');
 assert.ifError(help.error);assert.equal(help.status,0);
 assert.match(help.stdout,/Usage: app check/);
 console.log('PASS public native '+(notes?'Notes':'stream')+' build and no-window startup/shutdown: '+mode);
}finally{rmSync(temp,{recursive:true,force:true})}
