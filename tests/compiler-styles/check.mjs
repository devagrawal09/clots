import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
import {fixture,phases} from './fixtures.mjs';
checkSetup();
console.log('Vectors:',phases.join(' -> '));
const out=mkdtempSync(join(tmpdir(),'clots-native-styles-'));
const results=[];
try {
  workspace(out);
  const app=join(out,'apps/clots_app');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  copyFileSync(join(import.meta.dirname,'main.blood'),join(app,'main.blood'));
  for (const mutant of [false,true]) {
    const entry=join(out,'fixture.rx');
    writeFileSync(entry,fixture({mutant}));
    const {code,hosts}=await generate(entry);
    assert.equal(hosts.length,0);
    writeFileSync(join(app,'generated.blood'),code);
    const binary=join(out,mutant?'mutant':'original');
    build(out,'clots_app',binary);
    const run=spawnSync(binary,mutant?['mutant']:[],{stdio:'inherit',timeout:240000});
    results.push({mutant,status:run.status,error:run.error?.message});
    console.log(JSON.stringify(results.at(-1)));
  }
  assert.deepEqual(results.map(x=>x.status),[0,0]);
} finally {rmSync(out,{recursive:true,force:true});}
