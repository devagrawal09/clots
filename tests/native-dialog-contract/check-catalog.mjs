import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,packageFile,workspace} from '../../scripts/blood.mjs';
checkSetup();
const out=mkdtempSync(join(tmpdir(),'clots-modal-catalog-'));
try {
 workspace(out);
 const app=join(out,'apps/modal_checks'),binary=join(out,'modal-catalog');
 mkdirSync(app);writeFileSync(join(app,'package.blood'),packageFile('modal_checks'));
 copyFileSync(join(import.meta.dirname,'scope-catalog.blood'),join(app,'main.blood'));
 build(out,'modal_checks',binary);
 const r=spawnSync(binary,[],{encoding:'utf8',timeout:30000});
 process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
 assert.ifError(r.error);assert.equal(r.signal,null);assert.equal(r.status,0);
 assert.match((r.stdout??'')+(r.stderr??''),/PASS native modal catalog disagreement/);
} finally {rmSync(out,{recursive:true,force:true})}
