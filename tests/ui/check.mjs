// Run the library fixtures directly, without generated code or a window.
import {execFileSync, spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync, copyFileSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, packageFile, read, workspace} from '../../scripts/blood.mjs';

if (!process.argv[2] || !process.env.BLOOD_SRC || !process.env.BLOOD_BIN) {
  throw Error('set BLOOD_SRC and BLOOD_BIN, then run: node tests/ui/check.mjs OUT');
}
const out = resolve(process.argv[2]);
workspace(out);
const app = join(out, 'apps/ui_checks');
mkdirSync(app, {recursive: true});
writeFileSync(join(app, 'package.blood'), packageFile('ui_checks').replace(/}\s*$/, `
    ffi: .Some { value: Ffi { symbols: ["ui_checks_*"], common: Link { c_sources: ["host.c"] } } }
}
`));
copyFileSync(join(import.meta.dirname, 'host.c'), join(app, 'host.c'));
// Only in this build's copy of Blood: send deliveries through host.c, which can refuse them.
for (const [file, from, to] of [
  ['package.blood', '"blood_ui_*"', '"blood_ui_*", "ui_checks_*"'],
  ...['capabilities', 'a11y_update', 'set_ime_cursor', 'present_frame'].map(name =>
    ['host/abi.blood', `"blood_ui_${name}"`, `"ui_checks_${name}"`]),
]) {
  const path = join(out, 'pkg/ui', file), text = read(path);
  if (text.split(from).length !== 2) throw Error(`${file}: expected ${from} once`);
  writeFileSync(path, text.replace(from, to));
}
for (const file of readdirSync(import.meta.dirname)) {
  if (file.endsWith('.blood')) copyFileSync(join(import.meta.dirname, file), join(app, file));
}
const binary = join(out, 'ui-checks');
const mode = process.argv[3];
if (mode) {
  const variants = {
    'retired-generation': {
      file: 'records_validate.blood',
      from: 'if old.id.slot != 0 || old.id.generation == 0xffff_ffffu32 || id.generation != old.id.generation + 1 { return false }',
      to: 'if old.id.slot != 0 || old.id.generation == 0xffff_ffffu32 || (id.generation != old.id.generation + 1 && id.generation != old.id.generation) { return false }',
      call: 'if !structural_generation_contract()? { return 1 }',
      marker: /WRONG structural generation: retired instance accepted; stale Hole resolves replacement owner=true; revision 3/,
    },
    'event-key': {
      file: 'projection.blood', from: 'if n.key.bits != target.key || project_action(n) != target.action',
      to: 'if project_action(n) != target.action',
      call: 'record_contract()?', marker: /EVENT_VIOLATION accepted forged key/,
    },
    'row-edge': {
      file: 'records_order.blood', from: 'if offset < row_sum_round(end) {',
      to: 'if offset <= row_sum_round(end) {',
      call: 'row_interval_contract()?', marker: /INTERVAL_VIOLATION point \d+ rank \d+ expected \d+/,
    },
    'layout-gap': {
      file: 'layout_flex.blood', from: 'if count > 1 { gap * (count - 1).to_f32() } else { 0.0 }',
      to: 'if count > 1 { gap * count.to_f32() } else { 0.0 }',
      call: 'geometry_contract()', trap: /assertion_failed in ui_checks:ui_checks\.geo_rect at apps\/ui_checks\/geometry_contract\.blood:11\b/,
    },
    'ax-origin': {
      file: 'output_ax.blood', from: 'x: a.x - origin.x, y: a.y - origin.y, w: a.w, h: a.h,',
      to: 'x: a.x - origin.x, y: a.y, w: a.w, h: a.h,',
      call: 'ax_graph_contract()', trap: /assertion_failed in ui_checks:ui_checks\.graph_row at apps\/ui_checks\/geometry_contract\.blood:196\b/,
    },
  };
  const v = variants[mode];
  assert.ok(v, 'unknown mutant');
  const target=join(out,'pkg/clots',v.file), source=read(target);
  assert.equal(source.split(v.from).length,2,'exactly one real fault target');
  writeFileSync(target,source.replace(v.from,v.to));
  // Run only the same existing contract test, not an alternative oracle.
  // Other test functions are compiled unchanged but do not mask the witness.
  const main=join(app,'main.blood'), harness=read(main);
  const at=harness.indexOf('pub fn main() -> u8 fails { std.sys.IoError }');
  assert.ok(at>=0&&harness.indexOf('pub fn main() -> u8 fails { std.sys.IoError }',at+1)<0);
  writeFileSync(main,harness.slice(0,at)+`pub fn main() -> u8 fails { std.sys.IoError } {
    provide { std.sys.SystemStdio, ui.WindowHost, TestHost } {
        ${v.call}
        0u8
    }
}
`);
  build(out,'ui_checks',binary);
  const r=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
  process.stdout.write(r.stdout??''); process.stderr.write(r.stderr??'');
  assert.ifError(r.error);
  assert.ok(r.status!==null&&r.status!==0 || r.signal==='SIGABRT','expected semantic assertion failure');
  if(v.marker) assert.match(r.stdout??'',v.marker,'require actual independent oracle violation');
  else assert.match(r.stderr??'',v.trap,'require exact independent geometry/AX assertion site');
  console.log(`Caught actual native ${mode} fault`);
} else {
  build(out, 'ui_checks', binary);
  execFileSync(binary, [], {stdio: 'inherit'});
}
