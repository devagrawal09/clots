// Local build-time resources, no runtime file or network access.
import {existsSync,readFileSync,realpathSync,statSync} from 'node:fs';
import {dirname,join,relative,resolve,sep,isAbsolute} from 'node:path';
export const maxAssets=16, maxAssetBytes=1024*1024, maxAssetTotal=2*1024*1024;
const fail=message=>{throw Error('image-assets.json: '+message)};
export function imageAssets(entry){
 const root=realpathSync(dirname(resolve(entry))),manifest=join(root,'image-assets.json');
 if(!existsSync(manifest))return undefined;
 const inside=p=>{const name=relative(root,realpathSync(p));return name!==''&&name!=='..'&&!name.startsWith('..'+sep)&&!isAbsolute(name)};
 if(!inside(manifest)||!statSync(manifest).isFile()||statSync(manifest).size>65536)fail('manifest must be a bounded local regular file');
 let value;
 try{value=JSON.parse(readFileSync(manifest,'utf8'))}catch{fail('expected object of asset keys to local relative paths')}
 if(!value||typeof value!=='object'||Array.isArray(value))fail('expected object of asset keys to local relative paths');
 const entries=Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0);
 if(!entries.length||entries.length>maxAssets)fail('expected 1 to '+maxAssets+' assets');
 let total=0;
 return entries.map(([key,path])=>{
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(key))fail('invalid key '+JSON.stringify(key));
  if(typeof path!=='string'||!path||path.includes('\\')||path.includes('\0')||path.includes(':')||isAbsolute(path)||path.split('/').some(p=>p===''||p==='.'||p==='..'))fail(key+': expected app-relative file');
  const target=join(root,path);
  if(!existsSync(target))fail(key+': missing asset');
  if(!inside(target)||!statSync(target).isFile())fail(key+': asset must stay in app as a regular file');
  const size=statSync(target).size;
  if(!size||size>maxAssetBytes||total+size>maxAssetTotal)fail(key+': encoded byte limit exceeded');
  const bytes=readFileSync(target);
  if(bytes.length!==size)fail(key+': asset changed during build');
  total+=size;
  return {key,bytes};
 });
}
