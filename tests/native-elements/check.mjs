// Native contract only: no browser compiler, recording or browser runner.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read} from '../../scripts/blood.mjs';
checkSetup();
const mode = process.argv[2] ?? 'controls';
assert.ok(['controls','todo','pending-effects'].includes(mode) && process.argv.length <= 3, 'use check.mjs [todo|pending-effects]');
const todo = mode === 'todo', pending = mode === 'pending-effects';
const entry = join(import.meta.dirname, todo ? '../../examples/todo/todo.rx' : pending ? '../native-effects/app.rx' : 'app.rx');
const main = join(import.meta.dirname,todo ? 'todo.blood' : pending ? '../native-effects/main.blood' : 'main.blood');
const out = mkdtempSync(join(tmpdir(),'clots-native-elements-'));
try {
  const {code,hosts} = await generate(entry);
  assert.deepEqual(hosts.map(h => h.name), pending ? ['read'] : []);
  workspace(out);
  const app = join(out,'apps/clots_app'), binary = join(out,'native-elements');
  mkdirSync(app);
  writeHost(app,entry,hosts);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app',pending));
  writeFileSync(join(app,'generated.blood'),pending ? code + '\n' + read(main).replace(/^namespace clots_app\n/,'') : code);
  if (!pending) copyFileSync(main,join(app,'main.blood'));
  build(out,'clots_app',binary);
  const run = spawnSync(binary,[],{stdio:'inherit',timeout:30000});
  assert.equal(run.status,0,run.error?.message ?? 'native element contract');
  console.log(todo ? 'PASS actual Todo toggle and remove through headless native app' : pending ? 'PASS native pending/latest effect inputs across typed question replies' : 'PASS native accessibility/keyboard activation, no implicit field activation, authoritative edit acceptance/rejection, explicit accessible names, toggle/disabled, effect samples/cleanup/disposal, list lifetime, conditional remount and scoped nested keys');
} finally { rmSync(out,{recursive:true,force:true}); }
