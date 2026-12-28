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
writeFileSync(join(app, 'package.blood'), packageFile('ui_checks'));
for (const file of readdirSync(import.meta.dirname)) {
  if (file.endsWith('.blood')) copyFileSync(join(import.meta.dirname, file), join(app, file));
}
writeFileSync(join(app, 'output.blood'),
  read(join(root, 'examples/tracker/output.blood')).replaceAll('@APP@', 'ui_checks'));
const binary = join(out, 'ui-checks');
build(out, 'ui_checks', binary);
execFileSync(binary, [], {stdio: 'inherit'});
