// Generic native parity driver. A fixture supplies RX, a stock ui.View and
// its message reducer, and positional clicks. No fixture details enter here.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, join} from 'node:path';
import {build, checkSetup, generate, packageFile, read, root, workspace} from '../../scripts/blood.mjs';

const appName = 'clots_app';
const channels = ['draw', 'a11y', 'hit'];

function frameDiff(stdout) {
  const [prefix, stock, retained] = stdout.split(/^--- (?:stock|retained) ---\n/m);
  if (retained === undefined) return stdout.trimEnd();
  const diffs = channels.flatMap(channel => {
    const records = frame => frame.split('\n').filter(line => line.split('\t')[2] === channel);
    const want = records(stock), got = records(retained);
    let at = 0;
    const count = Math.max(want.length, got.length);
    while (at < count && want[at] === got[at]) at++;
    if (at === count) return [];
    return [
      `${channel}: record ${at + 1} (stock ${want.length} records, retained ${got.length})`,
      `  stock:    ${want[at] ?? '<missing>'}`,
      `  retained: ${got[at] ?? '<missing>'}`,
    ];
  });
  return [prefix.trimEnd(), ...diffs].join('\n');
}

export async function compareStock({entry, stock, clicks}) {
  checkSetup();
  assert.ok(clicks.every(i => Number.isSafeInteger(i) && i >= 0), 'expected positional button indices');
  const {code} = await generate(entry);
  const out = mkdtempSync(join(tmpdir(), 'clots-stock-'));
  try {
    workspace(out);
    const app = join(out, 'apps', appName), binary = join(out, 'stock-parity');
    mkdirSync(app);
    writeFileSync(join(app, 'package.blood'), packageFile(appName));
    writeFileSync(join(app, 'generated.blood'), code);
    writeFileSync(join(app, 'snapshot.blood'),
      read(join(root, 'examples/tracker/output.blood')).replaceAll('@APP@', appName));
    copyFileSync(join(import.meta.dirname, 'stock-main.blood'), join(app, 'main.blood'));
    copyFileSync(stock, join(app, 'stock.blood'));
    build(out, appName, binary);

    const result = spawnSync(binary, clicks.map(String), {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
    if (result.error) throw result.error;
    const label = basename(entry);
    assert.equal(result.status, 0,
      `${label}: exit ${result.status ?? result.signal}\n${frameDiff(result.stdout)}\n${result.stderr}`);
    const expected = Array.from({length: clicks.length + 1}, (_, i) => `pass ${i}\n`).join('');
    assert.equal(result.stdout, expected, `${label}: every published frame must be compared`);
    console.log(`${label}: ${clicks.length + 1} stock frames match (draw, a11y, hit)`);
  } finally {
    rmSync(out, {recursive: true, force: true});
  }
}
