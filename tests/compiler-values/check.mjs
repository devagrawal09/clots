import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace} from '../../scripts/blood.mjs';
import {fixture,rows} from './fixtures.mjs';
checkSetup();
// Expected values are literal text from the authored table, not a reference
// implementation executing the fixture. Encode only the Blood string syntax.
const label=(r,i,v)=>i+":"+r.name+"="+v;
const labels=phase=>rows.map((r,i)=>JSON.stringify(label(r,i,r.expected[phase])));
const mutation=rows.findIndex(r=>r.name==='findLast distinct');
assert.ok(mutation>=0);
const expected=`namespace clots_app
fn expected_values(phase: bool) -> Vec<str> {
    if phase { [${labels(1)}] } else { [${labels(0)}] }
}
fn mutant_row() -> u64 { ${mutation}u64 }
fn mutant_value() -> str { ${JSON.stringify(label(rows[mutation],mutation,'2'))} }
`;
const out=mkdtempSync(join(tmpdir(),'clots-native-values-'));
const results=[];
try {
  workspace(out);
  const app=join(out,'apps/clots_app');
  mkdirSync(app);
  writeFileSync(join(app,'package.blood'),packageFile('clots_app'));
  copyFileSync(join(import.meta.dirname,'main.blood'),join(app,'main.blood'));
  writeFileSync(join(app,'expected.blood'),expected);
  for (const mutant of [false,true]) {
    const entry=join(out,'fixture.rx');
    writeFileSync(entry,fixture({mutant}));
    const {code,hosts}=await generate(entry);
    assert.equal(hosts.length,0);
    writeFileSync(join(app,'generated.blood'),code);
    const binary=join(out,mutant?'mutant':'original');
    build(out,'clots_app',binary);
    const run=spawnSync(binary,mutant?['mutant']:[],{stdio:'inherit',timeout:240000});
    results.push({mutant,status:run.status,error:run.error?.message});
    console.log(JSON.stringify(results.at(-1)));
  }
  assert.deepEqual(results.map(x=>x.status),[0,0]);
} finally {rmSync(out,{recursive:true,force:true});}
