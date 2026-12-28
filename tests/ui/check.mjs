// Run the library fixtures directly, without generated code or a window.
import {execFileSync} from 'node:child_process';
import {mkdirSync, writeFileSync, copyFileSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, packageFile, read, root, workspace} from '../../scripts/blood.mjs';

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
writeFileSync(join(app, 'output.blood'),
  read(join(root, 'examples/tracker/output.blood')).replaceAll('@APP@', 'ui_checks'));
const binary = join(out, 'ui-checks');
build(out, 'ui_checks', binary);
execFileSync(binary, [], {stdio: 'inherit'});
