// Try to lose or damage typed text, then compare random editing with a plain text model.
//
//   node tests/controls/check.mjs OUT [SEEDS [FIRST]] [--hostless]
//
// Every probe prints its own line, so one run shows everything that is wrong.
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, packageFile, workspace} from '../../scripts/blood.mjs';

const [directory, ...args] = process.argv.slice(2);
const hostless = args.at(-1) === '--hostless';
if (hostless) args.pop();
if (!directory || args.length > 2 || args.some(arg => arg.startsWith('--')) ||
    !process.env.BLOOD_SRC || !process.env.BLOOD_BIN) {
  throw Error('set BLOOD_SRC and BLOOD_BIN, then run: node tests/controls/check.mjs OUT [SEEDS [FIRST]] [--hostless]');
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
build(out, 'control_checks', binary);
process.exitCode = spawnSync(binary, [args[0] ?? '200', args[1] ?? '1', ...(hostless ? ['--hostless'] : [])],
  {stdio: 'inherit'}).status ?? 1;
