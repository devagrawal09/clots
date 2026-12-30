// Real native event/record assertions, independent of browser output.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
import './admission.mjs';
if(process.argv.includes('--source-only')){const {code,hosts}=await generate(join(import.meta.dirname,'app.rx'));assert.equal(hosts.length,0);assert.ok(code.length>0);console.log('PASS checked whole Invoice source and no host');process.exit(0)}
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-collections-'));
try {
  const {code,hosts} = await generate(join(import.meta.dirname,'app.rx'));
  assert.equal(hosts.length,0);
  workspace(out);
  const app=join(out,'apps/clots_app'), binary=join(out,'native-collections');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),code);
  copyFileSync(join(import.meta.dirname,'main.blood'),join(app,'main.blood'));
  build(out,'clots_app',binary);
  const run=spawnSync(binary,[],{stdio:'inherit',timeout:30000});
  assert.equal(run.status,0,run.error?.message??'native collections fixture');
  console.log('PASS native Invoice: seeded scalar/record folds, callback index/list, empty seed updates, draft fee collapse, one-level scalar/list/mixed flatMap, search, reverse, clear and add');
} finally {rmSync(out,{recursive:true,force:true});}
