// Run the manifest from a clean checkout. Resume only on an explicit request for the same checkout and command.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import {closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {isAbsolute, join} from 'node:path';
import {root} from '../../../scripts/blood.mjs';
import {groups, macOnlyUI} from './manifest.mjs';

process.chdir(root);
const args = process.argv.slice(2);
if (args[0] === '--list') {
  for (const [name, command] of Object.entries(groups)) console.log(`${name}\t${command}`);
  process.exit(0);
}
let jobs = 1;
if (args[0] === '--jobs') { args.shift(); jobs = Number(args.shift()); }
assert.ok(Number.isInteger(jobs) && jobs >= 1 && jobs <= 4, 'use --jobs 1 through 4');
if (jobs > 1) {
  assert.equal(process.platform, 'linux', 'only Linux supports parallel lanes');
  assert.ok(!process.env.CLOTS_BUILD_LOCK, 'do not mix parallel builds with a shared build lock');
}
let resume;
if (args[0] === '--resume') {
  args.shift();
  resume = args.shift();
  assert.match(resume, /^engine-gate-[a-zA-Z0-9]{6}$/, 'pass only the run directory name under build/');
}
const selected = args.length ? args : Object.keys(groups);
for (const name of selected) assert.ok(Object.hasOwn(groups, name), `unknown group ${name}; see --list`);
assert.equal(new Set(selected).size, selected.length, 'duplicate group');
// Always use a fresh trace, even when running only the subscription mutation.
if (selected.includes('mistake-11') && !selected.includes('chromium')) selected.unshift('chromium');
const required = ['BLOOD_SRC', 'BLOOD_BIN', 'CHROMIUM'];
if (selected.includes('stores')) required.push('RX_MAIN_REF');
for (const key of required) assert.ok(isAbsolute(process.env[key] ?? ''), `set ${key} to an absolute path`);
const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
const sha = git('rev-parse', 'HEAD');
function clean() {
  assert.equal(git('rev-parse', 'HEAD'), sha, 'HEAD changed during the gate');
  git('diff', '--exit-code', '--quiet', 'HEAD');
}
clean();
mkdirSync('build', {recursive: true});
const out = resume ? join(root, 'build', resume) : mkdtempSync(join(root, 'build', 'engine-gate-'));
const work = mkdtempSync(join(out, 'work-'));
const header = `${sha} tree ${git('rev-parse', 'HEAD^{tree}')} ${process.platform} ${process.version} ${jobs} isolated lane(s)`;
const request = JSON.stringify({header, selected, paths: required.map(key => process.env[key])});
const manifest = join(out, 'run.json');
if (resume) assert.equal(readFileSync(manifest, 'utf8'), request, 'different commit, tools or groups');
else writeFileSync(manifest, request);
const results = [];
console.log(header, out);
const skips = selected.includes('ui') && process.platform !== 'darwin'
  ? Object.keys(macOnlyUI).map(name => `SKIP Mac only: ${name}`) : [];
for (const line of skips) console.log(line);
const queue = [];
for (const name of selected) {
  if (resume) {
    const path = join(out, `${name}.pass`);
    if (existsSync(path)) {
      const line = readFileSync(path, 'utf8');
      assert.ok(line.startsWith('PASS isolated-') && line.endsWith(` ${name}`));
      results.push(line);
      console.log('RESUME', line);
      continue;
    }
  }
  queue.push(name);
}
const deferMutation = queue.includes('chromium') && queue.includes('mistake-11');
if (deferMutation) queue.splice(queue.indexOf('mistake-11'), 1);
async function lane(id) {
  const cache = join(work, `cache-${id}`);
  mkdirSync(cache, {recursive: true});
  while (queue.length) {
    const name = queue.shift();
    const tmp = mkdtempSync(join(work, `tmp-${id}-`));
    const env = {...process.env, OUT: out, TMPDIR: tmp, XDG_CACHE_HOME: cache};
    for (const key of ['NOTES_RECORDING', 'RX_MAIN', 'RX_REF']) delete env[key];
    const log = openSync(join(out, `${name}.log`), 'w');
    let ok = false;
    try {
      clean();
      console.log(`START isolated-${id} ${name}`);
      writeFileSync(log, `ISOLATED ${id} ${sha} ${name} ${groups[name]}\n`);
      const child = spawn('bash', ['-ec', groups[name]], {env, stdio: ['ignore', log, log]});
      const [status] = await once(child, 'close');
      clean();
      ok = status === 0;
    } finally {
      closeSync(log);
      rmSync(tmp, {recursive: true, force: true});
    }
    const result = `${ok ? 'PASS' : 'FAIL'} isolated-${id} ${name}`;
    console.log(result);
    results.push(result);
    if (ok) writeFileSync(join(out, `${name}.pass`), result);
    if (name === 'chromium' && ok && deferMutation) queue.push('mistake-11');
  }
}
try {
  const lanes = await Promise.allSettled(Array.from('abcd'.slice(0, jobs), lane));
  for (const result of lanes) if (result.status === 'rejected') throw result.reason;
  clean();
  const pass = results.filter(line => line.startsWith('PASS')).length;
  const summary = `${pass}/${selected.length} passed; see ${out}`;
  writeFileSync(join(out, 'summary.log'), [header, ...skips, ...results, summary, ''].join('\n'));
  console.log(summary);
  if (pass !== selected.length) process.exitCode = 1;
} finally { rmSync(work, {recursive: true, force: true}); }
