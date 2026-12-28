// With the usual frontend and Blood setup, run npm ci --prefix tests/engine,
// then node --conditions=browser tests/engine/check.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build, checkSetup, packageFile, plan, workspace} from '../../scripts/blood.mjs';
import {generate} from '../../generator/engine/generate.mjs';
import {trace} from './solid.mjs';

checkSetup();
const file = join(import.meta.dirname, 'panels.rx');
// Pick siblings independently, hide a marked panel, then remount it twice.
const clicks = [2, 3, 4, 6, 0, 0, 1, 0, 1, 0, 2];
const expected = await trace(file, clicks);
assert.notDeepEqual(expected[0], expected[1], 'row click must change the reference');
const {code} = generate(await plan(file));
const out = mkdtempSync(join(tmpdir(), 'clots-engine-'));
try {
  workspace(out);
  const app = join(out, 'apps/clots_app'), binary = join(out, 'app');
  mkdirSync(app);
  writeFileSync(join(app, 'package.blood'), packageFile('clots_app'));
  writeFileSync(join(app, 'generated.blood'), code);
  copyFileSync(join(import.meta.dirname, 'main.blood'), join(app, 'main.blood'));
  build(out, 'clots_app', binary);
  const frames = execFileSync(binary, clicks.map(String), {encoding: 'utf8'}).split('\n');
  assert.equal(frames.pop(), '');
  assert.equal(frames.length, expected.length);
  for (const [step, line] of frames.entries()) {
    const leaves = line.split(' ').filter(Boolean).map(word => Buffer.from(word, 'hex').toString('utf8'));
    assert.deepEqual(leaves, expected[step], `frame ${step}: ${step ? `button ${clicks[step-1]}` : 'mount'}`);
  }
  console.log(`panels.rx: ${frames.length} frames match Solid 2.0.6`);
} finally {
  rmSync(out, {recursive: true, force: true});
}
