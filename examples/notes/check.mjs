// Direct native app plus its real typed storage Host, isolated temporary homes.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {build,checkSetup,generate,packageFile,read,workspace,writeHost} from '../../scripts/blood.mjs';
checkSetup();
const out = mkdtempSync(join(tmpdir(),'clots-native-notes-'));
try {
  const entry = join(import.meta.dirname,'app.rx');
  const {code,hosts} = await generate(entry);
  assert.deepEqual(hosts.map(h=>h.name).sort(), ['createFolder','createNote','deleteNote','loadNotebook','pinNote','saveNote']);
  workspace(out);
  const app=join(out,'apps/clots_app'), binary=join(out,'native-notes');
  mkdirSync(app);
  writeHost(app,entry,hosts);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  writeFileSync(join(app,'generated.blood'),code+'\n'+read(join(import.meta.dirname,'check.blood')).replace(/^namespace clots_app\n/,''));
  build(out,'clots_app',binary);
  const home=label=>{const h=join(out,label);mkdirSync(h);writeFileSync(join(h,'.clots-notes-test'),'isolated native app test');return h;};
  const file=h=>join(h,'Library','Application Support','Clots Notes','notes.json');
  const run=(h,mode,...args)=>{ const x=spawnSync(binary,[h,mode,...args],{cwd:h,env:{...process.env,HOME:h,USERPROFILE:h},stdio:'inherit',timeout:30000});assert.equal(x.status,0,x.error?.message??mode); };
  const h=home('workflow');
  run(h,'workflow');
  const bytes=readFileSync(file(h),'utf8'), book=JSON.parse(bytes);
  assert.equal(book.version,2);
  assert.equal(book.nextFolderId,4); assert.equal(book.nextNoteId,25);
  const note=book.notes.find(n=>n.id===11);
  assert.deepEqual([note.title,note.body,note.pinned],['Recovered title','Line 1\nLine 2',true]);
  assert.deepEqual(book.notes.filter(n=>n.folderId===3).map(n=>[n.id,n.title,n.body]),[[23,'Project one','Local notes']]);
  run(h,'reopen');
  const damaged=home('load-retry'); mkdirSync(dirname(file(damaged)),{recursive:true}); writeFileSync(file(damaged),'{invalid');
  run(damaged,'load-retry',bytes);
  assert.equal(readFileSync(file(damaged),'utf8'),bytes);
  console.log('PASS actual native Notes: form editing, drafts, held save, pin, create/delete, failure/retry and process reopen');
} finally {rmSync(out,{recursive:true,force:true});}
