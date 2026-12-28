// Real worker, real wake latch, no native surface required.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build, checkSetup, generate, packageFile, read, workspace, writeHost} from '../../../scripts/blood.mjs';

checkSetup();
const here = import.meta.dirname;
const entry = join(here, 'app.rx');
const {code, hosts} = await generate(entry);
const out = mkdtempSync(join(tmpdir(), 'clots-mailbox-'));
try {
  workspace(out);
  const app = join(out, 'apps/clots_app'), bin = join(out, 'probe');
  mkdirSync(app);
  writeFileSync(join(out,'host.blood'), 'pub fn Host.open(id: f64) -> Host { Host {} }');
  assert.throws(() => writeHost(app, join(out,'app.rx'), hosts), /expected pub fn Host\.open/);
  writeHost(app, entry, hosts);
  copyFileSync(join(here, 'latch-probe.blood'), join(out, 'pkg/clots/latch-probe.blood'));
  writeFileSync(join(app, 'main.blood'), code + read(join(here, 'probe.blood')).replace(/^namespace clots_app/, ''));
  writeFileSync(join(app, 'package.blood'), packageFile('clots_app', true));
  build(out, 'clots_app', bin);
  const run = args => spawnSync(bin, args, {cwd:out, env:{...process.env, HOME:out}, encoding:'utf8', timeout:8500});
  const ok = run([]);
  assert.equal(ok.status, 0, ok.stderr || ok.error?.message);
  assert.match(ok.stdout, /wake burst drained; wake detached/);
  assert.match(ok.stdout, /close drained in-flight and buffered saves/);
  assert.match(read(join(out,'Library/Application Support/Stock/stock.txt')), /^41(?:\.0)? -> 42(?:\.0)?$/);
  process.stdout.write(ok.stdout);
  const began = Date.now();
  const slow = run(['stall']);
  const elapsed = Date.now() - began;
  assert.equal(slow.status, 124, slow.stderr || slow.error?.message);
  assert.ok(elapsed >= 4900 && elapsed < 8500, `shutdown took ${elapsed}ms`);
  assert.match(slow.stderr, /host did not stop within 5 seconds/);
  assert.doesNotMatch(slow.stdout, /close drained/);
  console.log(`stalled save: exit 124 after ${elapsed}ms`);
} finally { rmSync(out, {recursive:true, force:true}); }
