// Run on macOS under the same Blood lock as the window suite.
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, packageFile, workspace} from '../../../scripts/blood.mjs';

if (process.platform !== 'darwin' || !process.argv[2]) {
  throw Error('run on macOS: node tests/window/ime-probe/check.mjs OUT');
}
const out = resolve(process.argv[2]);
const app = join(out, 'apps/ime_probe');
workspace(out);
mkdirSync(app, {recursive: true});
for (const f of ['main.blood', 'probe.m']) {
  copyFileSync(join(import.meta.dirname, f), join(app, f));
}
writeFileSync(join(app, 'package.blood'), packageFile('ime_probe').replace(/}\s*$/, `
    ffi: .Some { value: Ffi {
        symbols: ["probe_*"]
        macos: Link { c_sources: ["probe.m"], c_flags: ["-fobjc-arc"], frameworks: ["AppKit"] }
    } }
}
`));
const binary = join(out, 'probe');
build(out, 'ime_probe', binary);
execFileSync(binary, [], {stdio: 'inherit'});
