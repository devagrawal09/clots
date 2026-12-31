import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {generate} from '../../scripts/blood.mjs';

import {writeStreamHost} from '../../scripts/stream-build.mjs';

const entry=join(import.meta.dirname,'app.rx');
const {code,hosts,streams}=await generate(entry);
// A cursor on a nonempty V2 page is not proof older messages exist.
assert.doesNotMatch(code,/Earlier messages not loaded/);
assert.ok(code.includes('History request: up to 50 newest messages; older availability not checked.'));
assert.deepEqual(hosts,[
 {name:'interrupt',params:['str','str'],reply:'Result<bool, str>'},
 {name:'listSessions',params:['str'],reply:'Result<Vec<ListSessionsResultItem>, str>'},
 {name:'loadHistory',params:['str','str'],reply:'Result<LoadHistoryResult, str>'},
 {name:'loadOlder',params:['str','str','str'],reply:'Result<LoadOlderResult, str>'},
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
// The native alias arm invokes this real validator. This source marker
// prevents accidentally dropping canonical-origin refusal before that gate.
assert.match(host,/if base\.byte\(prefix\.len\)==48u8 \{return false\}/);

assert.match(code,/pub struct ListSessionsResultItem \{[^}]*pub directory: str/,'checked native list item must retain exact workspace');
// Source checks only: the real native decoder/proof below tests wire behavior.
assert.match(host,/\/api\/session\?limit=50&order=desc&archived=false/);
assert.match(host,/location=row\.field\("location"\)\?/);
assert.match(host,/directory=bounded\(location\.field\("directory"\)\?\.as_str\(\)\?,4096u64\)\?/);
assert.match(host,/if directory=="" \{fail WireError/);
assert.match(host,/time\.get_field\("archived"\)\? is \.Some\(_\) \{fail WireError/);

const out=mkdtempSync(join(tmpdir(),'clots-opencode-source-'));
try {writeStreamHost(out,entry,{hosts,streams})} finally {rmSync(out,{recursive:true,force:true})}
console.log(JSON.stringify({hosts,streams,bytes:Buffer.byteLength(code),sha256:createHash('sha256').update(code).digest('hex')},null,2));

const reducer=spawnSync(process.execPath,['--conditions=browser',join(import.meta.dirname,'check-reducer.mjs'),'--source-only'],{encoding:'utf8',timeout:30000});
assert.ifError(reducer.error);
assert.equal(reducer.status,0,reducer.stderr);
process.stdout.write(reducer.stdout);
console.log('PASS generated typed host signatures and stream item surface; native transport unmeasured');
