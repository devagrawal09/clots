#!/usr/bin/env node
// Turn one small .rx list app into a Blood app.
//
//   node --conditions=browser scripts/build-app.mjs examples/todo/todo.rx OUT
//   node --conditions=browser scripts/build-app.mjs examples/todo/todo.rx --print
//
// The style sheet is the .json file next to the .rx file. OUT/apps/clots_app/generated.blood is the
// generated app and OUT/app is the program. Needs scripts/setup.sh, BLOOD_SRC and BLOOD_BIN.
// --print only writes the generated Blood to stdout. It needs scripts/setup.sh but not Blood.
import {copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, read, root, workspace} from './blood.mjs';

const [input, output] = process.argv.slice(2);
const fail = message => { console.error(`build-app: ${message}`); process.exit(1); };
if (!input?.endsWith('.rx') || !output) fail('usage: build-app.mjs APP.rx OUT|--print');
const print = output === '--print', out = resolve(output);
let code;
try {
  checkSetup({blood: !print});
  if (!print && existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty`);
  ({code} = await generate(input, {sheet: JSON.parse(read(input.replace(/\.rx$/, '.json')))}));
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
  writeFileSync(join(app, 'generated.blood'), code);
  copyFileSync(join(root, 'examples/window/main.blood'), join(app, 'main.blood'));
  writeFileSync(join(app, 'package.blood'), packageFile('clots_app'));
  build(out, 'clots_app', join(out, 'app'));
} catch (error) {
  fail(error.message);
}
console.log(`built ${join(out, 'app')}`);
