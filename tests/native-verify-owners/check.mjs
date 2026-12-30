import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,read,workspace,writeHost} from '../../scripts/blood.mjs';
checkSetup();
const here=import.meta.dirname;
const common=read(join(here,'common.blood')).replace(/^namespace clots_app\n/,'');
const modes=process.argv[2]?[process.argv[2]]:['held','retired'];
for(const mode of modes){
  assert.ok(['held','retired'].includes(mode));
  const directory=join(here,mode),entry=join(directory,'app.rx');
  const {code,hosts}=await generate(entry);
  assert.deepEqual(hosts.map(h=>h.name),[mode==='held'?'gate':'read']);
  const proof=read(join(directory,'proof.blood')).replace(/^namespace clots_app\n/,'');
  const out=mkdtempSync(join(tmpdir(),'clots-owner-contract-'));
  try{
    workspace(out);
    const app=join(out,'apps/clots_app'),binary=join(out,'owners');
    mkdirSync(app);writeHost(app,entry,hosts);
    writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
    writeFileSync(join(app,'generated.blood'),code+'\n'+common+'\n'+proof);
    build(out,'clots_app',binary);
    const r=spawnSync(binary,[],{encoding:'utf8',timeout:60000});
    process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
    assert.ifError(r.error);assert.equal(r.status,0,mode);
    const passed=r.stdout.split('\n').filter(s=>s.startsWith(mode==='held'?'PASS held':'PASS retired'));
    assert.equal(passed.length,4,mode+' all four histories must pass');
  }finally{rmSync(out,{recursive:true,force:true})}
}
