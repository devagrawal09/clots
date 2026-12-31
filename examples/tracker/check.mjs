// Direct native contract check of the actual app, not a stock/browser comparison.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, read, workspace, writeHost} from '../../scripts/blood.mjs';

checkSetup();
const out = process.argv[2] && resolve(process.argv[2]);
if (!out || (existsSync(out) && readdirSync(out).length)) throw Error('usage: node examples/tracker/check.mjs NEW_OUT');
const reference=spawnSync(process.execPath,['--experimental-strip-types',join(import.meta.dirname,'reference-retired-assignment.mjs')],{stdio:'inherit',timeout:30000});
assert.ifError(reference.error);assert.equal(reference.signal,null);assert.equal(reference.status,0);
const entry = join(import.meta.dirname, 'tracker.rx');
const {code, hosts} = await generate(entry);
assert.deepEqual(hosts.map(h=>h.name), ['assignIssue']);
workspace(out);
const app = join(out, 'apps/clots_app'), binary = join(out, 'native-tracker');
mkdirSync(app);
writeHost(app, entry, hosts);
writeFileSync(join(app, 'package.blood'), packageFile('clots_app', true));
// The test alone needs the codec to inspect each real call before delivering it.
writeFileSync(join(app, 'generated.blood'), code + '\n' + read(join(import.meta.dirname, 'check.blood')).replace(/^namespace clots_app\n/, ''));
build(out, 'clots_app', binary);
const run = spawnSync(binary, [], {stdio:'inherit',timeout:30000});
assert.equal(run.status, 0, run.error?.message ?? 'native tracker contract');
console.log('PASS native Tracker: search, filter, selection, add/delete, keyed reorder, typed assignment success/failure, pending row state and root completion after row retirement');
