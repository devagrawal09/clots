// Run the UI package's own Blood test declarations, in addition to the
// standalone native fixtures. A listing is not an execution result.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {workspace} from '../../scripts/blood.mjs';

assert.ok(process.env.BLOOD_BIN&&process.env.BLOOD_SRC,'pinned Blood setup required');
const out=mkdtempSync(join(tmpdir(),'clots-ui-embedded-'));
const blood=resolve(process.env.BLOOD_BIN);
const env={...process.env,BLOOD_JOBS:'1',BLOOD_NO_VERDICT_CACHE:'1'};
function invoke(flags,limit){
  const r=spawnSync(blood,['--db',join(out,'db'),'test','pkg/clots/',...flags],
    {cwd:out,env,encoding:'utf8',timeout:limit,maxBuffer:16*1024*1024});
  process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
  assert.ifError(r.error);
  assert.equal(r.status,0,'Blood UI package test command');
  return (r.stdout??'')+(r.stderr??'');
}
try{
  workspace(out);
  console.log('Listing embedded UI tests (not yet executed)');
  invoke(['--list'],300000);
  if(!process.argv.includes('--list')) {
    console.log('Executing embedded UI tests, native release, cache disabled');
    invoke(['--release','--engine','native','--timeout','60','--show-output'],600000);
  }
}finally{rmSync(out,{recursive:true,force:true})}
