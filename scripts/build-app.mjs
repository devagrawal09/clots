#!/usr/bin/env node
// Turn an .rx entry into a Blood app.
//
//   node scripts/build-app.mjs examples/todo/todo.rx OUT
//   node scripts/build-app.mjs examples/todo/todo.rx --print
//   node scripts/build-app.mjs examples/opencode/app.rx OUT --network
//
// OUT/apps/clots_app/generated.blood is the
// generated app and OUT/app is the program. Needs scripts/setup.sh, BLOOD_SRC and BLOOD_BIN.
// --print only writes the generated Blood to stdout. It needs scripts/setup.sh but not Blood.
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, root, workspace, writeHost} from './blood.mjs';
import {generateStreamApp,writeStreamHost,streamPackageFile,streamMain} from './stream-build.mjs';

const [input, output, ...flags] = process.argv.slice(2);
const fail = message => { console.error(`build-app: ${message}`); process.exit(1); };
if (!input?.endsWith('.rx') || !output) fail('usage: build-app.mjs APP.rx OUT|--print [--network]');
const options=new Set();
for(const flag of flags){
  if(flag!=='--network')fail(`unknown option ${flag}`);
  if(options.has(flag))fail(`duplicate option ${flag}`);
  options.add(flag);
}
const network=options.has('--network');
const print = output === '--print', out = resolve(output);
// This is a checked app-side requirement, not authority. Accept exactly the
// known network capability only when the caller separately opts in. The
// Blood compiler still rejects any capabilities not provisioned by the build.
function requiresNetwork(entry) {
  const manifest=join(dirname(resolve(entry)),'host-capabilities.json');
  if(!existsSync(manifest))return false;
  let value;
  try{value=JSON.parse(readFileSync(manifest,'utf8'))}catch{throw Error('invalid host-capabilities.json: expected {"network":true}')}
  if(value===null || typeof value!=='object' || Array.isArray(value) ||
     Object.keys(value).length!==1 || value.network!==true){
    throw Error('invalid host-capabilities.json: expected {"network":true}');
  }
  return true;
}
let generated, streamed;
try {
  // Generate and validate capability scope before any Blood tool or output
  // workspace is needed. --print lets the author inspect exact wire types.
  checkSetup({blood:false});
  if (!print && existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty`);
  generated=await generate(input);
  streamed=Boolean(generated.streams?.length);
  if(streamed){
    const required=requiresNetwork(input);
    if(required&&!network)throw Error('network capability required; pass --network');
    if(network&&!required)throw Error('--network requires host-capabilities.json network:true');
    generated=await generateStreamApp(input,{network});
  }else if(network)throw Error('--network requires a standing stream app');
  if(!print)checkSetup();
} catch (error) {
  fail(`${input}: ${error.message}`);
}
const {code,hosts}=generated;
if (print) {
  writeFileSync(1, code);
  process.exit(0);
}
try {
  workspace(out);
  const app = join(out, 'apps/clots_app');
  mkdirSync(app);
  if(streamed){
    writeStreamHost(app,input,generated);
    writeFileSync(join(app,'main.blood'),streamMain({network}));
    writeFileSync(join(app,'package.blood'),streamPackageFile({network}));
  } else {
    writeHost(app, input, hosts);
    copyFileSync(join(root, 'examples/window', hosts.length ? 'hosted.blood' : 'main.blood'), join(app, 'main.blood'));
    writeFileSync(join(app, 'package.blood'), packageFile('clots_app', hosts.length > 0));
  }
  writeFileSync(join(app, 'generated.blood'), code);
  build(out, 'clots_app', join(out, 'app'));
  if(generated.images){
    const verified=spawnSync(join(out,'app'),['--validate-assets'],{stdio:'inherit',timeout:60000});
    if(verified.error||verified.status!==0){
      rmSync(join(out,'app'),{force:true});
      throw Error('packaged image decoder validation failed');
    }
  }
} catch (error) {
  fail(`${error.message}\nPartial build files may remain in ${out}. Retry with a new empty output directory.`);
}
console.log(`built ${join(out, 'app')}`);
