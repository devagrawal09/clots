// Native contract, not a Solid comparison. Supply the typed host reply while
// the field has marked text instead of waiting eight seconds for the Mac demo.
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build, generate, packageFile, workspace, writeHost} from '../../../scripts/blood.mjs';

const entry = join(import.meta.dirname, 'app.rx');
const {code, hosts} = await generate(entry);
const out = mkdtempSync(join(tmpdir(), 'clots-preedit-'));
try {
  workspace(out);
  const app = join(out, 'apps/clots_app'), binary = join(out, 'probe');
  mkdirSync(app);
  writeHost(app, entry, hosts);
  writeFileSync(join(app, 'package.blood'), packageFile('clots_app', true));
  writeFileSync(join(app, 'generated.blood'), code);
  copyFileSync(join(import.meta.dirname, 'main.blood'), join(app, 'main.blood'));
  build(out, 'clots_app', binary);
  execFileSync(binary, [], {stdio:'inherit'});
  console.log('Native preedit preserved in 6 cases (accepted difference, not a Solid match)');
} finally { rmSync(out, {recursive:true, force:true}); }
