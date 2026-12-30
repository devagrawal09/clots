import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build,checkSetup,generate,packageFile,workspace,read } from '../../scripts/blood.mjs';
checkSetup();
const root=import.meta.dirname;
const {code,hosts}=await generate(join(root,'app.rx'));
assert.equal(hosts.length,0);
const mode=process.argv[2]??'baseline';
assert.ok(['baseline','mutant'].includes(mode));
const out=mkdtempSync(join(tmpdir(),'clots-verify-frame-'));
const replaceOnce=(path,from,to)=>{
  const value=read(path);assert.equal(value.split(from).length,2,path+': exact test patch target');
  writeFileSync(path,value.replace(from,to));
};
try{
  workspace(out);
  const app=join(out,'apps/clots_app'), binary=join(out,'verify-frame');
  mkdirSync(app);
  for(const [file,from,to] of [
    ['package.blood','"blood_ui_*"','"blood_ui_*", "ui_checks_*"'],
    ...['capabilities','a11y_update','set_ime_cursor','present_frame'].map(n=>[
      'host/abi.blood',`"blood_ui_${n}"`,`"ui_checks_${n}"`]),
  ]) replaceOnce(join(out,'pkg/ui',file),from,to);
  // Test-only probe cannot be imported by normal clots runtime.
  copyFileSync(join(root,'window-probe.blood'),join(out,'pkg/clots','verification_frame_probe.blood'));
  replaceOnce(join(out,'pkg/clots/package.blood'),'"clots_system_dark"','"clots_system_dark", "ui_probe_*", "ui_checks_*"');
  copyFileSync(join(root,'../ui/host.c'),join(app,'host-base.c'));
  copyFileSync(join(root,'host.c'),join(app,'host.c'));
  const packageText=packageFile('clots_app').replace(/}\s*$/,`
    ffi: .Some { value: Ffi { symbols: ["ui_checks_*", "ui_probe_*"], common: Link { c_sources: ["host.c"] } } }
}
`);
  writeFileSync(join(app,'package.blood'),packageText);
  let main=read(join(root,'main.blood')).replace(/^namespace clots_app\n/,'');
  if(mode==='mutant'){
    // One exact line in real Loop.retry. A failed frame delivery is incorrectly
    // acknowledged without actually submitting it again. No crash required.
    replaceOnce(join(out,'pkg/clots/loop.blood'),
      'if !submit(w.pending_host, w.fb, ui.PRESENT_SYNC_TX) { return .Rebuild }',
      'if false && !submit(w.pending_host, w.fb, ui.PRESENT_SYNC_TX) { return .Rebuild }');
    assert.equal(main.split('EXPECT_MUTANT:bool=false').length,2);
    main=main.replace('EXPECT_MUTANT:bool=false','EXPECT_MUTANT:bool=true');
  }
  writeFileSync(join(app,'generated.blood'),code+'\n'+main);
  build(out,'clots_app',binary);
  const run=spawnSync(binary,[],{encoding:'utf8',timeout:30000});
  process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');
  assert.equal(run.status,0,run.error?.message??mode);
  if(mode==='baseline'){
    assert.match(run.stdout,/PASS invalid tape/);
    assert.match(run.stdout,/PASS 10 actual window retry histories/);
  }else{
    assert.match(run.stdout,/WRONG retry publication\/ack: step 3 refused 1/);
    assert.doesNotMatch(run.stdout,/SURVIVED/);
  }
}finally{rmSync(out,{recursive:true,force:true});}
