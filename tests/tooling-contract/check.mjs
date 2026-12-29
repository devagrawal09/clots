// Actual pinned frontend and public CLI, no native build or network needed.
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {root,checkSetup} from '../../scripts/blood.mjs';
checkSetup();
const cli=join(root,'scripts/build-app.mjs');
const pins=JSON.parse(readFileSync(join(root,'frontend/pins.json'),'utf8'));
const lock=JSON.parse(readFileSync(join(root,'frontend/package-lock.json'),'utf8'));
assert.equal(execFileSync('git',['-C',join(root,'frontend/upstream'),'rev-parse','HEAD'],{encoding:'utf8'}).trim(),pins.reactivescript.commit,'pinned RX checkout');
for(const path of ['node_modules/typescript','node_modules/@solidjs/compiler']){
  const installed=JSON.parse(readFileSync(join(root,'frontend',path,'package.json'),'utf8'));
  assert.equal(installed.version,lock.packages[path].version,'installed direct dependency must match lock');
}
const tmp=mkdtempSync(join(tmpdir(),'clots-tooling-contract-'));
function call(args,cwd=tmp){
  const r=spawnSync(process.execPath,[cli,...args],{cwd,encoding:'buffer',timeout:60000,maxBuffer:8*1024*1024});
  assert.ifError(r.error);return r;
}
function ok(r){assert.equal(r.status,0,r.stderr.toString());assert.ok(r.stdout.length>0);return r.stdout}
function refused(r,marker){assert.equal(r.status,1);assert.match(r.stderr.toString(),marker);assert.equal(r.stdout.length,0,'a refused compile must not emit code')}
const entry='import { Card } from "./card.rx"\nexport default component App() {\n  source name := "Sample"\n  <box><Card value={name} /><button label="Edit" onActivate={() => {name := "Next"}} /></box>\n}\n';
const card='export component Card(props: {value: string}) { <text value={props.value} /> }\n';
function fixture(dir,reverse=false){
  mkdirSync(dir,{recursive:true});
  const files=[['app.rx',entry],['card.rx',card]];
  for(const [name,data] of reverse?files.reverse():files)writeFileSync(join(dir,name),data);
  return join(dir,'app.rx');
}
try{
  const a=fixture(join(tmp,'one')),b=fixture(join(tmp,'deeper','two'),true);
  const first=ok(call([a,'--print'])),repeat=ok(call([a,'--print'])),moved=ok(call([b,'--print'],join(tmp,'deeper')));
  assert.deepEqual(repeat,first,'repeat generation must be byte identical');
  assert.deepEqual(moved,first,'same module content, different temporary path and creation order');
  const changed=join(tmp,'changed');const c=fixture(changed);
  writeFileSync(join(changed,'card.rx'),card.replace('props.value','props.value + "!"'));
  const different=ok(call([c,'--print']));
  assert.notDeepEqual(different,first,'source change is a meaningful control');
  console.log('CLI generated repeated/moved identical bytes, changed import distinct: '+createHash('sha256').update(first).digest('hex'));

  const missing=join(tmp,'missing.rx');
  writeFileSync(missing,entry.replace('./card.rx','./no-file.rx'));
  refused(call([missing,'--print']),/build-app:.*(?:no-file|module|import)/is);
  const invalid=join(tmp,'invalid.rx');
  writeFileSync(invalid,'export default component App() { <div /> }');
  refused(call([invalid,'--print']),/unsupported native element.*div/is);
  refused(call([join(tmp,'app.tsx'),'--print']),/usage: build-app/);
  const safe=join(tmp,'existing');mkdirSync(safe);
  const marker=Buffer.from([0,17,255,80]);writeFileSync(join(safe,'sentinel'),marker);
  refused(call([a,safe]),/not empty/);
  assert.deepEqual(readdirSync(safe),['sentinel']);
  assert.deepEqual(readFileSync(join(safe,'sentinel')),marker);
  const untouched=join(tmp,'untouched');
  refused(call([invalid,untouched]),/unsupported native element.*div/is);
  assert.equal(existsSync(untouched),false,'failed reader should not create partial output');
  console.log('CLI refusals preserved existing bytes and created no failed-admission artifact');
} finally {rmSync(tmp,{recursive:true,force:true})}
