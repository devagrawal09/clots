// Actual public compiler and its own no-window image decoder validation.
// Neither arm opens a window nor changes the original synthetic assets.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkSetup,root} from '../../scripts/blood.mjs';
const sourceOnly=process.argv[2]==='--source-only';
assert.ok(process.argv.length===2||sourceOnly);
const temp=mkdtempSync(join(tmpdir(),'clots-gallery-public-'));
try{
 const home=join(temp,'home'),bad=join(temp,'bad'),goodOut=join(temp,'good-build'),badOut=join(temp,'bad-build');
 mkdirSync(home);mkdirSync(join(bad,'assets'),{recursive:true});
 for(const name of ['app.rx','image-assets.json','assets/wide.ppm','assets/tall.ppm'])
  copyFileSync(join(import.meta.dirname,name),join(bad,name));
 // Exact original actual malformed control, not a source/manifest error.
 writeFileSync(join(bad,'assets/tall.ppm'),'not an image\n');
 const sha=createHash('sha256').update(readFileSync(join(bad,'assets/tall.ppm'))).digest('hex');
 assert.equal(sha,'c04bee9d659201c6647cbc29f7c2e1556b8370c54f4a50a32d84ceab2fddf6cd');
 assert.equal(createHash('sha256').update(readFileSync(join(import.meta.dirname,'assets/tall.ppm'))).digest('hex'),
  'c0fa2c44488bc34e8c8043d2d69b15cec2ae58498db336ba7f07fede89f1559f');
 console.log('PASS exact malformed public build fixture',sha);
 if(!sourceOnly){
  checkSetup();
  const env={...process.env,HOME:home,USERPROFILE:home};
  const build=(entry,out)=>spawnSync(process.execPath,['--conditions=browser',join(root,'scripts/build-app.mjs'),entry,out],{cwd:root,env,encoding:'utf8',timeout:600000,maxBuffer:12*1024*1024});
  const output=r=>{process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');assert.ifError(r.error);assert.equal(r.signal,null);};
  const good=build(join(import.meta.dirname,'app.rx'),goodOut);
  output(good);assert.equal(good.status,0);assert.ok(existsSync(join(goodOut,'app')));
  const help=spawnSync(join(goodOut,'app'),['check','--help'],{cwd:goodOut,env,encoding:'utf8',timeout:30000});
  output(help);assert.equal(help.status,0);assert.match(help.stdout,/Usage: app check/);
  console.log('PASS public gallery actual valid asset build and no-window help');
  const failed=build(join(bad,'app.rx'),badOut);
  output(failed);assert.equal(failed.status,1);
  const raw=(failed.stdout??'')+(failed.stderr??'');
  assert.match(raw,/ok: built clots_app\.main/);
  assert.match(raw,/^clots: image decode failed: tall$/m);
  assert.match(raw,/^build-app: packaged image decoder validation failed$/m);
  assert.ok(!existsSync(join(badOut,'app')),'failed decoder must leave no executable');
  console.log('PASS actual public malformed decoder rejection and removed binary');
 }
}finally{rmSync(temp,{recursive:true,force:true})}
