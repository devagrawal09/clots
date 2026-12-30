import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {imageAssets,maxAssetBytes} from '../../scripts/image-assets.mjs';
import {generate as generateApp} from '../../scripts/blood.mjs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
const root=import.meta.dirname, entry=join(root,'app.rx');
const app=readFileSync(entry,'utf8');
const check=(source)=>generate(readPlan(entry,path=>path===entry?source:readFileSync(path,'utf8')));
assert.throws(()=>check(app),/image requires image-assets.json/);
const full=await generateApp(entry);
assert.equal(full.images,true);assert.deepEqual(full.hosts,[]);assert.equal(full.streams,undefined);
for(const marker of ['image: true','role: .Some(.Image)','port: .ImageAsset','image_asset_index','t.image_asset(','c.assets.push(clots.ImageAsset'])assert.ok(full.code.includes(marker),marker);
console.log('PASS checked Gallery source, exact packaged asset table',full.code.length,createHash('sha256').update(full.code).digest('hex'));
const direct=body=>generate(readPlan('/synthetic/image.rx',()=>`export default component A(){ ${body} }`),{assets:[{key:'wide',bytes:Buffer.from([1])}]});
assert.ok(direct('<image source="wide" label="Known" style={{w:20,h:30}}/>').images);
for(const [body,why] of [
 ['<image source="missing" label="Unknown" style={{w:20,h:30}}/>',/unknown packaged image asset: missing/],
 ['<image source={42} label="Wrong" style={{w:20,h:30}}/>',/type mismatch.*source/],
 ['<image source="wide" style={{w:20,h:30}}/>',/image.label/],
 ['<image source="wide" label="Missing style"/>',/image.style/],
 ['<image source="wide" label="Missing height" style={{w:20}}/>',/style.*h/],
 ['<image source="wide" label="Fill" style={{w:"fill",h:30}}/>',/type mismatch.*style/],
 ['<image source="wide" label="Gap" style={{w:20,h:30,gap:1}}/>',/type mismatch.*style/],
 ['<image source="wide" label="Click" style={{w:20,h:30}} onActivate={()=>{}}/>',/image.onActivate/],
 ['<image source="wide" label="Children" style={{w:20,h:30}}><text value="no"/></image>',/native leaf.*children/],
])assert.throws(()=>direct(body),why,body);
console.log('PASS typed numeric dimension/source/label/leaf and interaction refusals');
const dir=mkdtempSync(join(tmpdir(),'clots-assets-source-'));
try{
 const local=join(dir,'app'),outside=join(dir,'outside.ppm'),input=join(local,'app.rx');
 mkdirSync(local);writeFileSync(input,'');writeFileSync(outside,'synthetic outside');
 writeFileSync(join(local,'wide.ppm'),readFileSync(join(root,'assets/wide.ppm')));
 const manifest=value=>writeFileSync(join(local,'image-assets.json'),JSON.stringify(value));
 assert.equal(imageAssets(input),undefined);
 manifest({wide:'wide.ppm'});
 assert.deepEqual(imageAssets(input).map(a=>a.key),['wide']);
 const bad=[
  [{wide:'../outside.ppm'},/relative file/],
  [{wide:outside},/relative file/],
  [{wide:'https://example.invalid/a.png'},/relative file/],
  [{wide:'missing.ppm'},/missing asset/],
  [{wide:'folder'},/regular file/],
  [{'invalid/key':'wide.ppm'},/invalid key/],
  [{},/expected 1 to/],
  [Object.fromEntries(Array.from({length:17},(_,i)=>['key'+i,'wide.ppm'])),/expected 1 to/],
 ];
 mkdirSync(join(local,'folder'));
 symlinkSync(outside,join(local,'escape.ppm'));
 bad.push([{wide:'escape.ppm'},/stay in app/]);
 writeFileSync(join(local,'large.ppm'),Buffer.alloc(maxAssetBytes+1));
 bad.push([{wide:'large.ppm'},/byte limit/]);
 for(const [value,why] of bad){manifest(value);assert.throws(()=>imageAssets(input),why);}
 // Malformed content is retained only until actual pinned decoder build
 // verification; a header/extension guess is not claimed as validation.
 writeFileSync(join(local,'malformed.ppm'),'not an image');
 manifest({bad:'malformed.ppm'});
 assert.equal(imageAssets(input)[0].bytes.toString(),'not an image');
 console.log('PASS explicit local-only manifest, path, count, encoded byte preflight; malformed decoder runtime check pending');
}finally{rmSync(dir,{recursive:true,force:true})}
const neighbor=app.replace('<image source={asset} label={label} style={{w:larger?180:120,h:larger?100:120}}/>','<text value={label}/>');
assert.notEqual(neighbor,app);
const out=check(neighbor);
assert.deepEqual(out.hosts,[]);assert.equal(out.streams,undefined);
assert.ok(out.code.length>0);
console.log('PASS neighboring text source generated',out.code.length,'chars (not Gallery)');
const manifest=JSON.parse(readFileSync(join(root,'image-assets.json'),'utf8'));
assert.deepEqual(manifest,{wide:'assets/wide.ppm',tall:'assets/tall.ppm'});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const [key,dims,raw,rgba] of [
 ['wide','4 2','beb35a9d32b02aaaef8efec8dde37d59f9dc3e64a933189375f799e78abb074c','1ce4848a6b477a62f8e34c2c903f74c8dc4796eea436f629f9da46819bd2fa87'],
 ['tall','2 4','c0fa2c44488bc34e8c8043d2d69b15cec2ae58498db336ba7f07fede89f1559f','5f2b3fcbfcc128f5785f1361b550834ff1aedd6b72a065a1babbcd29dd7d22f3']
]){
 const bytes=readFileSync(join(root,manifest[key])), header=Buffer.from('P6\n'+dims+'\n255\n');
 assert.equal(sha(bytes),raw);
 assert.ok(bytes.subarray(0,header.length).equals(header));
 const rgb=bytes.subarray(header.length);
 assert.equal(rgb.length,24);
 const expected=Buffer.alloc(32,255);
 for(let i=0;i<8;i++)rgb.copy(expected,4*i,3*i,3*i+3);
 assert.equal(sha(expected),rgba);
 console.log('PASS fixture bytes',key,'raw',raw,'expected opaque RGBA',rgba);
}
