import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,packageFile,workspace,read} from '../../scripts/blood.mjs';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
import {regions} from '../../generator/engine/regions.mjs';
import {loadModules} from '../../frontend/upstream/ref/src/modules.ts';
import {checkModules} from '../../frontend/upstream/ref/src/check.ts';

checkSetup();
const entry='/synthetic/app.rx';
assert.ok(process.argv.length===2 || (process.argv.length===3&&process.argv[2]==='--historical'),
  'usage: check.mjs [--historical]');
const historical=process.argv[2]==='--historical';
const original=read(join(import.meta.dirname,'app.rx'));
const target='recordAnswer: number = record[key]';
assert.equal(original.split(target).length,2);
const source=historical?original:original.replace(target,'recordAnswer: number = record.quantity');
console.log(JSON.stringify({phase:'diagnostic-scope',historical,sourceVariant:historical?'original mixed':'bracket-only, record answer held valid'}));
const load=p=>p===entry?source:undefined;
const upstream=checkModules(loadModules(entry,load)).diags;
console.log(JSON.stringify({phase:'upstream',diagnostics:upstream}));
assert.equal(upstream.length,0);
const p=readPlan(entry,load);
const generated=generate(p);
assert.deepEqual(generated.hosts,[]);
console.log(JSON.stringify({phase:'generated',sha256:createHash('sha256').update(generated.code).digest('hex')}));

// Checked types are read independently from the exact authored declaration
// object and its expression, not inferred from emitted helper names.
const appDecl=p.modules.get(entry).decls.find(d=>d.k==='component'&&d.name==='App');
const templates=regions(p).templates;
const names=['listAnswer','stringAnswer','recordAnswer','optionalList','optionalString','guardedList',
  'guardedString','guardedRecord','savedNumber','savedString'];
const root=templates[0];
const calls=[];
for(const name of names){
  const d=appDecl.decls.find(d=>d.name===name);
  const cell=root.cells.find(c=>c.e===(d.e??d.init));
  assert.ok(d&&cell,name);
  console.log(JSON.stringify({phase:'checked-type',name,decl:p.types.get(d),expr:p.types.get(d.e??d.init),source:cell.source}));
  calls.push(`    raw(app,"${name}",${cell.source})?`);
}
// Real conditional operation cells; only one region will be live after click.
// A missing/unallocated source is not an observed runtime value.
const branchNames={2:'list',3:'record',4:'upper',5:'trim'};
for(const region of templates.slice(1)){
  assert.ok(branchNames[region.id]);
  for(const cell of region.cells){
    const op=cell.e.f?.name;
    assert.ok(op);
    calls.push(`    raw(app,"${branchNames[region.id]}.${op}",${cell.source})?`);
  }
}
assert.equal(calls.length,16);
const rawSource='priv fn source_reads(app: App) needs { std.sys.Stdio } fails { std.sys.IoError } {\n'+calls.join('\n')+'\n}\n';

// Explicitly test original audit's .at required assignment refusals; report
// actual reader disposition, never count a rejected source as native outcome.
for(const [name,decl] of [
 ['list-at-required','source xs:number[] := [10,20]\nanswer:number=xs.at(99)'],
 ['string-at-required','source word:string := "ab"\nanswer:string=word.at(99)'],
]){
  const text='export default component App(){\n'+decl+'\n<text value={str(answer)}/>\n}';
  const read=p=>p===entry?text:undefined;
  let outcome,diagnostic;
  try {generate(readPlan(entry,read));outcome='generated'} catch(e){outcome='refused';diagnostic=String(e.message??e)}
  const rx=checkModules(loadModules(entry,read)).diags;
  console.log(JSON.stringify({phase:'source-only-control',name,outcome,diagnostic,upstream:rx}));
  // These are existing optional contract controls, not proposed bracket policy.
  assert.equal(outcome,'refused',name);
  assert.match(diagnostic,/RX type mismatch/);
}

const out=mkdtempSync(join(tmpdir(),'clots-index-native-'));
const controls=new Set(['list-in','string-in-upper','string-in-trim',...(historical?['record-number']:[])]);
const modes=['list-in','list-out','string-in-upper','string-out-upper','string-in-trim','string-out-trim',
  ...(historical?['record-number','record-missing','record-string','record-bool']:[])];
try {
  workspace(out);
  const app=join(out,'apps/clots_app'),binary=join(out,'index-native');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  writeFileSync(join(app,'generated.blood'),generated.code+'\n'+rawSource+
    read(join(import.meta.dirname,'main.blood')).replace(/^namespace clots_app\n/,''));
  try{build(out,'clots_app',binary)}
  catch(error){console.log(JSON.stringify({phase:'blood-compile-failure',error:String(error.message??error)}));throw error}
  console.log(JSON.stringify({phase:'blood-compile-succeeded'}));
  const results=[];
  for(const mode of modes){
    const run=spawnSync(binary,[mode],{cwd:out,encoding:'utf8',timeout:30000});
    const row={phase:'native-result',mode,status:run.status,signal:run.signal,error:run.error?.message??null,
      stdout:run.stdout??'',stderr:run.stderr??'',terminal:(run.stdout??'').includes('NATIVE_DIAGNOSTIC_TERMINAL '+mode)};
    results.push(row);
    console.log(JSON.stringify(row));
  }
  const failedControls=results.filter(r=>controls.has(r.mode)&&(r.status!==0||!r.terminal));
  console.log(JSON.stringify({phase:'summary',completed:results.filter(r=>r.terminal&&r.status===0).length,
    attempted:results.length,failedControls:failedControls.map(r=>r.mode),
    nonterminal:results.filter(r=>r.status!==0||!r.terminal).map(r=>r.mode)}));
  assert.equal(failedControls.length,0,'positive native controls must complete');
  // No assertion on invalid bracket or dynamic-record outcomes; measure first.
} finally {rmSync(out,{recursive:true,force:true})}
