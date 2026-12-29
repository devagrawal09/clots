// Native-only low-level resolver controls. The app.rx scenario in the same
// gate group remains the visible UI differential; no browser gold is invented.
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {build,checkSetup,generate,packageFile,read,workspace} from '../../../scripts/blood.mjs';
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-name-ports-'));
try {
  const {code,hosts}=await generate(join(import.meta.dirname,'app.rx'));
  assert.equal(hosts.length,0);
  workspace(out);
  const app=join(out,'apps/clots_app'), binary=join(out,'name-ports');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  // Exercise the actual private resolver in its generated namespace.
  writeFileSync(join(app,'generated.blood'),code+'\n'+read(join(import.meta.dirname,'ports.blood')));
  build(out,'clots_app',binary);
  const child=spawnSync(binary,[],{stdio:'inherit',timeout:30000});
  assert.equal(child.status,0,child.error?.message??'raw-port invariants');
  console.log('PASS full Hole identity, duplicate prior first-match, reordered and changed names, new-generation linked label routing');
} finally {rmSync(out,{recursive:true,force:true});}
