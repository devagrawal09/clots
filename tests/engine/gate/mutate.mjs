// Never edit the checkout. A failed build or an unrelated assertion is a failure
// of this test, not evidence that the oracle caught a planted mistake.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, join, resolve} from 'node:path';
import mistakes from './mistakes.json' with {type: 'json'};

const {group, fixture, file, before, after, expect, difference} = mistakes[process.argv[2]];
const dir = mkdtempSync(join(tmpdir(), 'clots-mutation-'));
try {
  for (const path of ['tests/engine', 'generator/engine', 'frontend/reader', 'scripts', 'ui', 'examples/todo',
    'frontend/solid-runtime.mjs', 'frontend/web-views.mjs', 'frontend/package.json', 'generator/order.blood']) {
    cpSync(path, join(dir, path), {recursive: true, filter: src => basename(src) !== 'node_modules'});
  }
  for (const path of ['frontend/tsx', 'frontend/node_modules', 'frontend/upstream', 'tests/engine/node_modules', 'examples/notes']) {
    symlinkSync(resolve(path), join(dir, path), 'dir');
  }
  const target = join(dir, file), text = readFileSync(target, 'utf8');
  assert.ok(text.includes(before), `missing mutation site in ${file}: ${before}`);
  writeFileSync(target, text.replace(before, () => after));
  const args = fixture === 'question' ? ['tests/engine/derived/check.mjs'] :
    fixture === 'ordering' ? ['tests/engine/effects/native.mjs', join(process.env.OUT, 'effects.json'), 'ordering'] :
    group === 'chromium-owners' ? ['tests/engine/effects/native.mjs', join(process.env.OUT, 'owners.json'), fixture] :
    group === 'forms' ? ['tests/engine/form-rules/check.mjs', 'native', fixture] :
    ['tests/engine/check.mjs', fixture];
  const result = spawnSync(process.execPath, ['--conditions=browser', ...args], {cwd: dir, encoding: 'utf8'});
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  console.log(output);
  assert.equal(result.status, 1, 'mutated replay should fail its assertion');
  assert.ok(output.includes(`AssertionError [ERR_ASSERTION]: ${expect}`), `expected failure: ${expect}`);
  if (difference) assert.ok(output.includes(difference), `expected difference:\n${difference}`);
  if (fixture === 'ordering') assert.match(output, /blood trap: assertion_failed in clots_app:clots_app\.verify_jobs/);
  console.log(`Caught: ${expect}`);
} finally {
  rmSync(dir, {recursive: true, force: true});
}
