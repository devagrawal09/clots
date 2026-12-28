// Exercise the check-mode drain after a real worker reply, then again while
// the worker is idle. No native surface is available on the headless Linux lane.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build, generate, packageFile, read, workspace, writeHost} from '../../../scripts/blood.mjs';

const fixture = join(import.meta.dirname, '../mailbox');
function replaceOnce(text, from, to) {
  assert.equal(text.split(from).length, 2, `expected exactly one ${from}`);
  return text.replace(from, to);
}

for (const endless of [false, true]) {
  const dir = mkdtempSync(join(tmpdir(), 'clots-focus-'));
  try {
    const entry = join(dir, 'followups.rx');
    const source = read(join(fixture, 'followups.rx'));
    writeFileSync(entry, endless ? replaceOnce(source, 'source forever := false', 'source forever := true') : source);
    for (const file of ['api.d.rx', 'host.blood']) copyFileSync(join(fixture, file), join(dir, file));
    const {code, hosts} = await generate(entry);
    workspace(dir);
    const app = join(dir, 'apps/clots_app');
    mkdirSync(app);
    writeHost(app, entry, hosts);
    writeFileSync(join(app, 'generated.blood'), code);
    copyFileSync('examples/window/hosted.blood', join(app, 'main.blood'));
    writeFileSync(join(app, 'package.blood'), packageFile('clots_app', true));
    if (process.platform === 'linux') {
      // Change only this disposable build. Keep the real wake latch, mailbox,
      // generated app, retained loop and drain; do not claim OS window coverage.
      console.log('Linux headless: skip surface-open guard and use synthetic wake host 1');
      const file = join(dir, 'pkg/clots/app_window_check.blood');
      const source = replaceOnce(read(file), 'if !sh.is_open() { return window_error("could not open offscreen surface")? }', '');
      writeFileSync(file, replaceOnce(source, 'wake_attach(sh.host_handle(), 0)', 'wake_attach(1, 0)'));
    } else {
      console.log('Native offscreen surface, unmodified window check');
    }
    const bin = join(dir, 'app');
    build(dir, 'clots_app', bin);
    for (const args of endless ? [[]] : [[], ['press', 'Again'], ['press', 'Continue']]) {
      const r = spawnSync(bin, ['check', 'settle', ...args], {
        encoding: 'utf8', env: {...process.env, HOME: dir}, timeout: 15000,
      });
      if (r.error) throw r.error;
      console.log({endless, args, status: r.status}, r.stdout, r.stderr);
      if (endless || args[1] === 'Continue') {
        assert.equal(r.status, 1);
        assert.match(r.stderr, /focus\/ref follow-ups did not settle after 8 rounds/);
        assert.doesNotMatch(r.stdout, /^tree /m);
      } else {
        assert.equal(r.status, 0);
        assert.match(r.stdout, args.length ? /\tTurns 140\t/ : /\tTurns 70\t/);
        const right = r.stdout.match(/^(\d+) parent=.*\tRight\t/m);
        assert.ok(right);
        assert.equal(r.stdout.match(/^tree .* focus=(\d+)/m)?.[1], right[1]);
      }
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
}
