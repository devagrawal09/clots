// Run on macOS under the shared Blood build lock.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, packageFile, workspace} from '../../../scripts/blood.mjs';

if (process.platform !== 'darwin' || !process.argv[2]) {
  throw Error('run on macOS: node tests/window/check-focus/check.mjs OUT');
}
const out = resolve(process.argv[2]);
if (existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty`);
workspace(out);
const app = join(out, 'apps/clots_app');
mkdirSync(app);
copyFileSync(join(import.meta.dirname, 'main.blood'), join(app, 'main.blood'));
writeFileSync(join(app, 'package.blood'), packageFile('clots_app'));
const binary = join(out, 'app');
build(out, 'clots_app', binary);

function check(mode, ...args) {
  const result = spawnSync(binary, ['check', ...args], {
    encoding: 'utf8', timeout: 10000, env: {...process.env, CLOTS_TEST_FOCUS_MODE: mode},
  });
  assert.ifError(result.error);
  return result;
}

const finite = check('finite');
assert.equal(finite.status, 0, finite.stderr);
const first = finite.stdout.match(/^(\d+) .*?\ta\t$/m)?.[1];
assert.ok(first);
// At 64 turns the second button is focused; the 65th must make it back to a.
assert.match(finite.stdout, new RegExp(`^tree .* focus=${first}$`, 'm'));

for (const args of [['startup'], ['tab', 'key', 'tab']]) {
  const loop = check(...args);
  assert.equal(loop.status, 1, loop.stderr);
  assert.match(loop.stderr, /^clots: .*focus.*did not settle after \d+ rounds/im);
  assert.equal(loop.stdout, '');
}
console.log('check focus: finite chain settles; startup and input loops fail with a diagnostic');
