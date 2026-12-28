// Requires a native offscreen surface, like tests/window/check.mjs.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const out = mkdtempSync(join(tmpdir(), 'clots-followups-'));
try {
  const build = join(import.meta.dirname, '../../../scripts/build-app.mjs');
  const entry = join(import.meta.dirname, 'followups.rx');
  execFileSync(process.execPath, ['--conditions=browser', build, entry, out], {stdio:'inherit'});
  const run = (...args) => spawnSync(join(out, 'app'), ['check', 'settle', ...args], {
    env:{...process.env, HOME:out}, encoding:'utf8', timeout:15000,
  });
  const finite = run();
  assert.equal(finite.status, 0, finite.error?.message ?? finite.stderr);
  const tree = finite.stdout;
  assert.match(tree, /\tTurns 70\t/);
  const right = tree.match(/^(\d+) parent=.*\tRight\t/m);
  assert.ok(right, tree);
  assert.equal(tree.match(/^tree .* focus=(\d+)/)?.[1], right[1], tree);
  // A late host wake can accidentally supply another batch. Repeat after
  // the worker is idle to distinguish a real drain from that coincidence.
  const again = run('press', 'Again');
  assert.equal(again.status, 0, again.error?.message ?? again.stderr);
  assert.match(again.stdout, /\tTurns 140\t/);
  console.log('hosted check settled 70 alternating focus requests twice');
  const loop = run('press', 'Continue');
  assert.equal(loop.status, 1, loop.error?.message ?? loop.stderr);
  assert.match(loop.stderr, /focus\/ref follow-ups did not settle after 8 rounds/);
  assert.doesNotMatch(loop.stdout, /^tree /m);
  console.log('hosted check stopped an endless focus loop without publishing a snapshot');
} finally {
  rmSync(out, {recursive:true, force:true});
}
