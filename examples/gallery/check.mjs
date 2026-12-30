import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read} from '../../scripts/blood.mjs';
const mode=process.argv[2]??'all';
const dimensions=['dimension-negative-width','dimension-zero-width','dimension-overflow-width','dimension-negative-height','dimension-zero-height','dimension-overflow-height','dimension-tape'];
assert.ok(['all','workflow','upload','invalid','wrong-image','cover','release','dimensions','--source-only',...dimensions].includes(mode));
const dim=mode==='dimensions'||dimensions.includes(mode);
const gen=await generate(join(import.meta.dirname,dim?'dimensions.rx':'app.rx'));
assert.equal(gen.images,true);assert.deepEqual(gen.hosts,[]);
function replaceOnce(value,from,to){assert.equal(value.split(from).length,2,'exact one actual path '+from);return value.replace(from,to);}
const wrong=replaceOnce(gen.code,'"tall" => 1u32','"tall" => 2u32');
const paint=read(join(import.meta.dirname,'../../ui/output_paint.blood'));
const cover=replaceOnce(paint,'let scale=std.num.min<f32>(box.w/image.width.to_f32(),box.h/image.height.to_f32())','let scale=std.num.max<f32>(box.w/image.width.to_f32(),box.h/image.height.to_f32())');
console.log('PASS exact independent generated resource selection and runtime contain mutation seams');
if(mode==='--source-only'){
 const d=await generate(join(import.meta.dirname,'dimensions.rx'));
 assert.equal(d.images,true);assert.deepEqual(d.hosts,[]);
 console.log('PASS independent checked dynamic dimension source',d.code.length);
}
if(mode!=='--source-only'){
 checkSetup();
 const out=mkdtempSync(join(tmpdir(),'clots-gallery-native-'));
 try{
  workspace(out);
  const app=join(out,'apps/clots_app'),binary=join(out,'gallery');
  mkdirSync(app);
  const pkg=packageFile('clots_app').replace(/}\s*$/, `
    ffi: .Some { value: Ffi { symbols: ["ui_gallery_*"], common: Link { c_sources: ["host.c"] } } }
}
`);
  writeFileSync(join(app,'package.blood'),pkg);
  copyFileSync(join(import.meta.dirname,'check-image-host.c'),join(app,'host.c'));
  for(const [file,from,to] of [
   ['package.blood','"blood_ui_*"','"blood_ui_*", "ui_gallery_*"'],
   ...['image','image_release','capabilities','present_frame'].map(n=>['host/abi.blood',`"blood_ui_${n}"`,`"ui_gallery_${n}"`]),
  ]){const p=join(out,'pkg/ui',file);writeFileSync(p,replaceOnce(read(p),from,to));}
  if(mode==='cover')writeFileSync(join(out,'pkg/clots/output_paint.blood'),cover);
  writeFileSync(join(app,'generated.blood'),mode==='wrong-image'?wrong:gen.code);
  copyFileSync(join(import.meta.dirname,'proof.blood'),join(app,'main.blood'));
  build(out,'clots_app',binary);
  const cases=mode==='all'?['workflow','upload','invalid']:mode==='wrong-image'||mode==='cover'?['workflow']:mode==='dimensions'?dimensions:[mode];
  const failures=[];
  for(const arm of cases){
   const r=spawnSync(binary,[arm],{encoding:'utf8',timeout:30000});
   const raw=(r.stdout??'')+(r.stderr??'');
   process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
   assert.ifError(r.error);assert.equal(r.signal,null);
   if(mode==='wrong-image'||mode==='cover'){
    assert.equal(r.status,101);
    assert.match(raw,mode==='wrong-image'?/^WRONG image texture expected 2 got 1$/m:/^WRONG contain geometry expected 120x60 got 240x120$/m);
    assert.doesNotMatch(raw,/PASS native Gallery/);
    console.log('PASS actual compiled semantic mutation',mode);
   }else{
    const marker=arm==='workflow'?/PASS native Gallery exact RGBA/:arm==='upload'?/PASS actual cold upload refusal/:arm==='invalid'?/PASS actual pinned decoder named malformed tall/:arm==='release'?/PASS explicit safe image release/:/PASS independent dynamic dimensions/;
    console.log('actual native arm',arm,'exit',r.status);
    if(r.status!==0||!marker.test(raw))failures.push(arm);
   }
  }
  assert.deepEqual(failures,[]);
 }finally{rmSync(out,{recursive:true,force:true})}
}
