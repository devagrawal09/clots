// Try to lose or damage typed text, then compare random editing with a plain text model.
//
//   node tests/controls/check.mjs OUT [SEEDS [FIRST]] [--hostless]
//
// Every probe prints its own line, so one run shows everything that is wrong.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, packageFile, workspace} from '../../scripts/blood.mjs';

const [directory, ...args] = process.argv.slice(2);
const mutant = args.at(-1) === '--mutant-undo-direction';
if(mutant) args.pop();
const hostless = args.at(-1) === '--hostless';
if (hostless) args.pop();
if (!directory || args.length > 2 || args.some(arg => arg.startsWith('--')) ||
    !process.env.BLOOD_SRC || !process.env.BLOOD_BIN) {
  throw Error('set BLOOD_SRC and BLOOD_BIN, then run: node tests/controls/check.mjs OUT [SEEDS [FIRST]] [--hostless] [--mutant-undo-direction]');
}
const out = resolve(directory);
workspace(out);
const app = join(out, 'apps/control_checks');
mkdirSync(app, {recursive: true});
writeFileSync(join(app, 'package.blood'), packageFile('control_checks'));
for (const file of readdirSync(import.meta.dirname)) {
  if (file.endsWith('.blood')) copyFileSync(join(import.meta.dirname, file), join(app, file));
}
const binary = join(out, 'control-checks');
if(mutant){
  const target=join(out,'pkg/clots/editor_area.blood');
  const source=readFileSync(target,'utf8');
  const from='a.select(frame.selection.anchor, frame.selection.caret)';
  assert.equal(source.split(from).length,2,'exact actual undo selection restoration');
  writeFileSync(target,source.replace(from,'let (lo, hi) = ordered_selection(frame.selection)\n    a.select(lo, hi)'));
  // Run only the existing literal Unicode/undo oracle in the copied test
  // workspace, so a different old check cannot mask the desired witness.
  const main=join(app,'probes.blood'),harness=readFileSync(main,'utf8');
  const at=harness.indexOf('pub fn main() -> u8 fails { std.sys.IoError }');
  assert.ok(at>=0);
  writeFileSync(main,harness.slice(0,at)+`pub fn main() -> u8 fails { std.sys.IoError } {
    provide { std.sys.SystemEnv, std.sys.SystemStdio, ui.WindowHost } {
      let r = Report {}
      unicode_literal_contract(mut r)?
      std.sys.Stdio.write_out("\${r.run} checks, \${r.bad} wrong\\n")?
      if r.bad == 0 {0} else {1}
    }
}
`);
}
build(out, 'control_checks', binary);
if(mutant){
  const r=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
  process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
  assert.ifError(r.error);
  assert.equal(r.status,1,'compiled editor mutant must fail independent checked values');
  const failures=r.stdout.split('\n').filter(s=>s.startsWith('WRONG '));
  assert.deepEqual(failures,[
    'WRONG single-line: undo restores selection direction',
    'WRONG multi-line: undo restores selection direction',
  ]);
  assert.match(r.stdout,/2 wrong/);
  console.log('PASS actual editor undo selection-direction mutation caught');
}else{
  process.exitCode = spawnSync(binary, [args[0] ?? '200', args[1] ?? '1', ...(hostless ? ['--hostless'] : [])],
    {stdio: 'inherit'}).status ?? 1;
}
