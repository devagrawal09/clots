import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync,existsSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,read,writeHost,root} from '../../scripts/blood.mjs';
import {generateStreamApp} from '../../scripts/stream-build.mjs';
const mode=process.argv[2]??'all';
assert.ok(['baseline','--source-only','all','native','public','wrong-image','late-validation-control','mutant-preflight'].includes(mode));
const out=mkdtempSync(join(tmpdir(),'clots-host-images-'));
const here=import.meta.dirname,gallery=join(root,'examples/gallery');
const prepare=(dir,{image=true,host=true,bad=false}={})=>{
  mkdirSync(dir,{recursive:true});
  const original=read(join(here,'app.rx'));
  let source=original;
  if(!image)source=source.replace('<image source={asset} label="Asset" style={{w:120,h:120}}/>','<text value={asset}/>');
  if(!host)source=read(join(gallery,'app.rx'));
  writeFileSync(join(dir,'app.rx'),source);
  if(host)for(const f of ['api.d.rx','host.blood'])copyFileSync(join(here,f),join(dir,f));
  if(image){
    mkdirSync(join(dir,'assets'));
    for(const f of ['image-assets.json','assets/wide.ppm','assets/tall.ppm'])copyFileSync(join(gallery,f),join(dir,f));
    if(bad)writeFileSync(join(dir,'assets/tall.ppm'),'not an image\n');
  }
  return join(dir,'app.rx');
};
const replaceOnce=(value,from,to)=>{assert.equal(value.split(from).length,2,'exact one path '+from);return value.replace(from,to)};
const output=r=>{process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');assert.ifError(r.error);assert.equal(r.signal,null);return (r.stdout??'')+(r.stderr??'')};
try{
 const plain=await generate(prepare(join(out,'hostless'),{host:false}));
 const hosted=await generate(prepare(join(out,'host-only'),{image:false}));
 assert.equal(plain.images,true);assert.deepEqual(plain.hosts,[]);
 assert.equal(hosted.images,undefined);assert.deepEqual(hosted.hosts,[{name:'pickAsset',params:['str'],reply:'Result<str, str>'}]);
 const entry=prepare(join(out,'source'));
 if(mode==='baseline'){
   await assert.rejects(()=>generate(entry),/packaged static images currently require a hostless app/);
   console.log('PASS old named composition refusal; both isolated generation controls accepted (not a native runtime bug)');
 }else{
   const gen=await generate(entry);
   assert.equal(gen.images,true);assert.deepEqual(gen.hosts,hosted.hosts);assert.equal(gen.streams,undefined);
   for(const marker of ['image_asset_index','c.assets.push(clots.ImageAsset','MailboxWindow','pickAsset'])assert.ok(gen.code.includes(marker),marker);
   console.log('PASS checked typed host and packaged image co-generation');
   // Keep the standing-stream refusal real: the same already supported
   // stream-only source first generates an actual typed worker, then gains
   // just a bundled image. No ordinary Host is needed in either arm.
   const streamSource='import {feed} from "./stream-api"\nexport default component App(){source item:number = await* feed("A");<box>{errored fallback(e){<text value={e.message}/>} {{loading fallback {<text value="loading"/>} {<text value={str(item)}/>}}}}</box>}\n';
   const streamApi='export pure fn feed(key:string):AsyncIterable<number>\n';
   const streamDir=join(out,'stream-only');mkdirSync(streamDir);
   const streamEntry=join(streamDir,'app.rx');
   writeFileSync(streamEntry,streamSource);writeFileSync(join(streamDir,'stream-api.d.rx'),streamApi);
   const single=await generateStreamApp(streamEntry);
   assert.deepEqual(single.hosts,[]);assert.deepEqual(single.streams,[{name:'feed',params:['str'],item:'f64'}]);
   assert.equal(single.images,undefined);assert.match(single.code,/pub struct StreamWindow/);
   const combinedDir=join(out,'stream-image'),combined=prepare(combinedDir,{host:false});
   writeFileSync(join(combinedDir,'stream-api.d.rx'),streamApi);
   writeFileSync(combined,replaceOnce(streamSource,'</box>','<image source="wide" label="Asset" style={{w:120,h:120}}/></box>'));
   const refusal=/packaged static images currently do not support standing streams/;
   await assert.rejects(()=>generate(combined),refusal);
   await assert.rejects(()=>generateStreamApp(combined),refusal);
   console.log('PASS actual ordinary-host-free stream worker source, named stream+image refusals in direct and worker generation');
   if(mode!=='--source-only')checkSetup();
   if(['all','native','wrong-image','late-validation-control','mutant-preflight'].includes(mode)){
     const buildDir=join(out,'native');workspace(buildDir);
     const app=join(buildDir,'apps/clots_app'),binary=join(buildDir,'probe');
     mkdirSync(app);
     const late=mode==='late-validation-control';
     const preflightMutant=mode==='mutant-preflight';
     const validation=late||preflightMutant;
     const mutant=mode==='wrong-image';
     writeHost(app,entry,gen.hosts);
     assert.match(read(join(app,'open-host.blood')),/Host\.open\(home\)/);
     if(preflightMutant){
       // Actual production wrapper, with just its new early preflight call
       // removed. The unchanged library run_window fallback handles valid
       // --validate-assets, but the real worker must have opened Host first.
       const wrapper=read(join(root,'examples/window/hosted.blood'));
       const early='        if clots.asset_preflight_exit(catalog)? is .Some(code) { return code }\n';
       const mutated=replaceOnce(wrapper,early,'');
       writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
       writeFileSync(join(app,'generated.blood'),gen.code);
       writeFileSync(join(app,'main.blood'),mutated);
     }else if(late){
       // Compile the former hosted entry ordering *as a deliberate negative
       // control*, independent from production entry composition. It opens
       // the worker before validation. The synthetic Host.open is observable.
       writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
       writeFileSync(join(app,'generated.blood'),gen.code);
       writeFileSync(join(app,'main.blood'),`namespace clots_app
pub fn main() -> u8 fails { std.sys.IoError } {
    provide { std.sys.SystemEnv, std.sys.SystemStdio, std.sys.SystemProcess, std.sys.Threads.Live,
        std.sys.SystemFs, std.sys.Clock.Live,
        ui.WindowHost, clots.AppearanceHost, clots.WindowWakeHost } {
        let (links, thread) = start_mailbox()?
        defer { drain_host(links, move thread); close_mailbox(links) }
        if app_catalog().image_error() is .Some(_) { return 1u8 }
        0u8
    }
}
`);
     }else{
       const pkg=packageFile('clots_app',true).replace(/}\s*$/, '\n    ffi: .Some { value: Ffi { symbols: ["ui_gallery_*"], common: Link { c_sources: ["host.c"] } } }\n}\n');
       writeFileSync(join(app,'package.blood'),pkg);
       copyFileSync(join(gallery,'check-image-host.c'),join(app,'host.c'));
       for(const [file,from,to] of [
         ['package.blood','"blood_ui_*"','"blood_ui_*", "ui_gallery_*"'],
         ...['image','image_release','capabilities','present_frame'].map(n=>['host/abi.blood',`"blood_ui_${n}"`,`"ui_gallery_${n}"`])
       ]){const p=join(buildDir,'pkg/ui',file);writeFileSync(p,replaceOnce(read(p),from,to));}
       const fixture=read(join(gallery,'proof.blood'));
       assert.equal(fixture.split('fn submit_press(').length,2);
       const helpers=fixture.split('fn submit_press(')[0].replace(/^namespace clots_app\n/,'');
       const proof=read(join(here,'proof.blood')).replace(/^namespace clots_app\n/,'');
       const code=mutant?replaceOnce(gen.code,'"tall" => 1u32','"tall" => 2u32'):gen.code;
       writeFileSync(join(app,'generated.blood'),code+'\n'+helpers+'\n'+proof);
     }
     build(buildDir,'clots_app',binary);
     const home=join(out,'native-home');mkdirSync(home);
     const marker=join(home,'.clots-host-images-open');
     assert.ok(!existsSync(marker),'fresh observer marker');
     const r=spawnSync(binary,validation?['--validate-assets']:[],{cwd:buildDir,env:{...process.env,HOME:home,USERPROFILE:home},encoding:'utf8',timeout:30000});
     const raw=output(r);
     assert.equal(readFileSync(marker,'utf8'),'fixture host opened');
     if(preflightMutant){
       assert.equal(r.status,0);assert.doesNotMatch(raw,/unknown window option|image decode failed/);
       console.log('PASS compiled early-preflight deletion: valid decoder exit0 but actual Host.open marker observed');
     }else if(late){assert.equal(r.status,0);console.log('PASS late validation negative control: actual Host.open ran before asset validation');}
     else if(mutant){
       assert.equal(r.status,101);
       assert.match(raw,/^HOST_IMAGE_HELD actual reply tall received, still wide$/m);
       assert.match(raw,/^WRONG image texture expected 2 got 1$/m);
       assert.doesNotMatch(raw,/PASS native hosted Gallery/);
       console.log('PASS mutant actual accepted host result selecting wrong texture caught');
     }else{
       assert.equal(r.status,0);assert.match(raw,/PASS native hosted Gallery typed replies/);
     }
   }
   if(['all','public'].includes(mode)){
     const home=join(out,'public-home');mkdirSync(home);
     const env={...process.env,HOME:home,USERPROFILE:home},marker=join(home,'.clots-host-images-open');
     const publicBuild=(entry,target)=>spawnSync(process.execPath,['--conditions=browser',join(root,'scripts/build-app.mjs'),entry,target],{cwd:root,env,encoding:'utf8',timeout:600000,maxBuffer:12*1024*1024});
     const goodDir=join(out,'good-build'),badDir=join(out,'bad-build');
     const good=publicBuild(entry,goodDir);output(good);assert.equal(good.status,0);
     assert.ok(existsSync(join(goodDir,'app')));assert.ok(!existsSync(marker),'public build validation invoked Host.open');
     const run=(...args)=>spawnSync(join(goodDir,'app'),args,{cwd:goodDir,env,encoding:'utf8',timeout:30000});
     const again=run('--validate-assets');output(again);assert.equal(again.status,0);assert.ok(!existsSync(marker),'direct validation invoked Host.open');
     const bad=publicBuild(prepare(join(out,'bad-source'),{bad:true}),badDir);const raw=output(bad);
     assert.equal(bad.status,1);assert.match(raw,/ok: built clots_app\.main/);
     assert.match(raw,/^clots: image decode failed: tall$/m);
     assert.match(raw,/^build-app: packaged image decoder validation failed$/m);
     assert.ok(!existsSync(join(badDir,'app')));assert.ok(!existsSync(marker),'malformed validation invoked Host.open');
     // Real normal no-window startup path; no headless GPU claim. It must
     // open Host and positive marker independently validates the observer.
     const help=run('check','--help');const helpRaw=output(help);
     assert.equal(help.status,0);assert.match(helpRaw,/Usage: app check/);
     assert.equal(readFileSync(marker,'utf8'),'fixture host opened');
     console.log('PASS valid and malformed decoder preflight omitted Host.open; ordinary startup positive opened Host');
   }
 }
}finally{rmSync(out,{recursive:true,force:true})}
