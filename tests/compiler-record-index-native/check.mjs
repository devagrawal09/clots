import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,packageFile,workspace,read} from '../../scripts/blood.mjs';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
import {loadModules} from '../../frontend/upstream/ref/src/modules.ts';
import {checkModules} from '../../frontend/upstream/ref/src/check.ts';

const entry='/synthetic/app.rx', source=read(join(import.meta.dirname,'app.rx'));
const load=p=>p===entry?source:undefined;
const upstream=checkModules(loadModules(entry,load)).diags;
assert.equal(upstream.length,0,JSON.stringify(upstream));
const p=readPlan(entry,load), generated=generate(p);
assert.deepEqual(generated.hosts,[]);
const decl=p.modules.get(entry).decls.find(d=>d.k==='component'&&d.name==='App');
for(const [name,kind] of Object.entries({candidate:'unknown',numberResult:'number',
  stringResult:'string',flagResult:'boolean',knownNumber:'number',knownString:'string',keyedNumber:'number'})){
  const d=decl.decls.find(d=>d.name===name);
  assert.ok(d,name);
  assert.equal(p.types.get(d)?.kind,kind,name);
  assert.equal(p.types.get(d.e)?.kind,kind,name+' expression');
  console.log(JSON.stringify({phase:'checked-type',name,kind}));
}
console.log(JSON.stringify({phase:'generated',sha256:createHash('sha256').update(generated.code).digest('hex')}));
if(process.argv.includes('--source-only')) process.exit(0);
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-record-guards-'));
try{
  workspace(out);
  const app=join(out,'apps/clots_app'),binary=join(out,'record-guards');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),generated.code+'\n'+
    read(join(import.meta.dirname,'main.blood')).replace(/^namespace clots_app\n/,''));
  build(out,'clots_app',binary);
  const run=spawnSync(binary,[],{cwd:out,encoding:'utf8',timeout:30000});
  console.log(JSON.stringify({phase:'native',status:run.status,signal:run.signal,
    error:run.error?.message??null,stdout:run.stdout??'',stderr:run.stderr??''}));
  assert.equal(run.status,0);
  assert.match(run.stdout,/NATIVE_RECORD_GUARDS_OK/);
  assert.equal(run.stdout.match(/^COMMIT /gm)?.length,5);
  assert.equal(run.stdout.match(/^SCREEN /gm)?.length,35);
}finally{rmSync(out,{recursive:true,force:true})}
