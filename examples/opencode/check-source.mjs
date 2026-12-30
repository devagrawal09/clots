import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {generate,writeHost} from '../../scripts/blood.mjs';

const entry=join(import.meta.dirname,'app.rx');
const {code,hosts,streams}=await generate(entry);
assert.deepEqual(hosts,[
 {name:'interrupt',params:['str','str'],reply:'Result<bool, str>'},
 {name:'listSessions',params:['str'],reply:'Result<Vec<ListSessionsResultItem>, str>'},
 {name:'loadHistory',params:['str','str'],reply:'Result<LoadHistoryResult, str>'},
 {name:'replyPermission',params:['str','str','str','str'],reply:'Result<(), str>'},
 {name:'sendPrompt',params:['str','str','str'],reply:'Result<str, str>'}
]);
assert.deepEqual(streams,[{name:'events',params:['str','f64'],item:'EventsStreamItem'}]);
const host=readFileSync(join(import.meta.dirname,'host.blood'),'utf8');
for(const name of ['EventsStreamItemPermissionSome','EventsStreamItem','ListSessionsResultItem','LoadHistoryResultMessagesItemPartsItem','LoadHistoryResultMessagesItem','LoadHistoryResultPermissionsItem','LoadHistoryResult']){
 assert.ok(code.includes('struct '+name+' {'),name);
 assert.ok(host.includes(name),name);
}
assert.ok(!host.includes('EventsResult'));
const out=mkdtempSync(join(tmpdir(),'clots-opencode-source-'));
try {writeHost(out,entry,hosts)} finally {rmSync(out,{recursive:true,force:true})}
console.log(JSON.stringify({hosts,streams,bytes:Buffer.byteLength(code),sha256:createHash('sha256').update(code).digest('hex')},null,2));

const reducer=spawnSync(process.execPath,['--conditions=browser',join(import.meta.dirname,'check-reducer.mjs'),'--source-only'],{encoding:'utf8',timeout:30000});
assert.ifError(reducer.error);
assert.equal(reducer.status,0,reducer.stderr);
process.stdout.write(reducer.stdout);
console.log('PASS generated typed host signatures and stream item surface; native transport unmeasured');
