// Native contract only: no browser compiler, recording or browser runner.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
checkSetup();
const todo = process.argv[2] === 'todo';
assert.ok(process.argv.length === 2 || todo && process.argv.length === 3, 'use check.mjs or check.mjs todo');
const entry = todo ? join(import.meta.dirname,'../../examples/todo/todo.rx') : join(import.meta.dirname,'app.rx');
const main = join(import.meta.dirname,todo ? 'todo.blood' : 'main.blood');
const out = mkdtempSync(join(tmpdir(),'clots-native-elements-'));
try {
  const {code,hosts} = await generate(entry);
  assert.equal(hosts.length,0);
  workspace(out);
  const app = join(out,'apps/clots_app'), binary = join(out,'native-elements');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),code);
  copyFileSync(main,join(app,'main.blood'));
  build(out,'clots_app',binary);
  const run = spawnSync(binary,[],{stdio:'inherit',timeout:30000});
  assert.equal(run.status,0,run.error?.message ?? 'native element contract');
  console.log(todo ? 'PASS actual Todo toggle and remove through headless native app' : 'PASS native accessibility/keyboard activation, no implicit field activation, authoritative edit acceptance/rejection, accessibility labels, toggle/disabled, effects, list lifetime, conditional remount and scoped nested keys');
} finally { rmSync(out,{recursive:true,force:true}); }
