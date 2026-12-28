#!/usr/bin/env node
// Turn an .rx entry into a Blood app.
//
//   node --conditions=browser scripts/build-app.mjs examples/todo/todo.rx OUT
//   node --conditions=browser scripts/build-app.mjs examples/todo/todo.rx --print
//
// OUT/apps/clots_app/generated.blood is the
// generated app and OUT/app is the program. Needs scripts/setup.sh, BLOOD_SRC and BLOOD_BIN.
// --print only writes the generated Blood to stdout. It needs scripts/setup.sh but not Blood.
import {copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, root, workspace, writeHost} from './blood.mjs';

const [input, output] = process.argv.slice(2);
const fail = message => { console.error(`build-app: ${message}`); process.exit(1); };
if (!input?.endsWith('.rx') || !output) fail('usage: build-app.mjs APP.rx OUT|--print');
const print = output === '--print', out = resolve(output);
let code, hosts;
try {
  checkSetup({blood: !print});
  if (!print && existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty`);
  ({code, hosts} = await generate(input));
} catch (error) {
  fail(`${input}: ${error.message}`);
}
if (print) {
  writeFileSync(1, code);
  process.exit(0);
}
try {
  workspace(out);
  const app = join(out, 'apps/clots_app');
  mkdirSync(app);
  writeHost(app, input, hosts);
  writeFileSync(join(app, 'generated.blood'), code);
  copyFileSync(join(root, 'examples/window', hosts.length ? 'hosted.blood' : 'main.blood'), join(app, 'main.blood'));
  writeFileSync(join(app, 'package.blood'), packageFile('clots_app', hosts.length > 0));
  build(out, 'clots_app', join(out, 'app'));
} catch (error) {
  fail(`${error.message}\nPartial build files may remain in ${out}. Retry with a new empty output directory.`);
}
console.log(`built ${join(out, 'app')}`);
