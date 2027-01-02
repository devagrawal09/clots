import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build,checkSetup,generate,packageFile,workspace,writeHost,read,root} from '../../scripts/blood.mjs';
const here=import.meta.dirname,mode=process.argv[2]??'native';assert.ok(['--source-only','baseline','native'].includes(mode));
const expected=JSON.parse(read(join(here,'adversarial-frames.json')));
for(let pass=1;pass<=2;pass++){
 const ref=spawnSync(process.execPath,['--conditions=browser',join(here,'adversarial-reference.mjs')],{cwd:root,encoding:'utf8',timeout:30000});assert.ifError(ref.error);assert.equal(ref.signal,null);assert.equal(ref.status,0,ref.stderr);assert.deepEqual(JSON.parse(ref.stdout),expected);console.log('PASS pinned RX adversarial composite reference',pass,expected.length);
}
const entry=join(here,'adversarial/app.rx'),{code,hosts}=await generate(entry);assert.deepEqual(hosts,[{name:'readData',params:[],reply:'Result<f64, str>'},{name:'readOther',params:[],reply:'Result<f64, str>'}]);
for(const [slot,site,saved] of [[6,2,[1,3,4]],[7,3,[1,3,4]],[8,4,[1,3,4]],[9,5,[1,3]],[10,6,[1,3]],[11,7,[2,3,4]],[12,8,[1,5]]]){
 const needle=`app.heap.objects[app.root.s${slot}.ref_id].memo = Callback { site: ${site}, saved: [${saved.map(v=>'app.root.s'+v).join(', ')}] }`;assert.equal(code.split(needle).length,2);
}
console.log('PASS checked adversarial source',code.length);
if(mode!=='--source-only'){
 checkSetup();const out=mkdtempSync(join(tmpdir(),'clots-composite-adversarial-'));
 try{
  workspace(out);const app=join(out,'apps/clots_app'),binary=join(out,'proof');mkdirSync(app);writeHost(app,entry,hosts);writeFileSync(join(app,'package.blood'),packageFile('clots_app',true));
  const events=read(join(root,'tests/native-backed-key-question/proof.blood')),text=read(join(root,'tests/native-serialized-memo/proof.blood'));assert.equal(events.split('fn owner(').length,2);assert.equal(text.split('fn handles(').length,2);const helpers=[events.split('fn owner(')[0],text.split('fn handles(')[0]].map(s=>s.replace(/^namespace clots_app\n/,'')).join('\n');
  writeFileSync(join(app,'generated.blood'),code+'\n'+helpers+'\n'+read(join(here,'adversarial-proof.blood')).replace(/^namespace clots_app\n/,''));build(out,'clots_app',binary);
  const mismatches=[],controls=[];let frames=0;
  for(const [arm,phases] of Object.entries({failure:['Initial','First','Choose','Second','Tick','Retry','Landed','ChooseAgain','FinalTick'],reverse:['Initial','First','Choose','Second','Tick','ChooseAgain','Retry','Landed','FinalTick']})){
   const run=spawnSync(binary,[arm],{cwd:out,encoding:'utf8',timeout:30000});console.log('ARM',arm);process.stdout.write(run.stdout??'');process.stderr.write(run.stderr??'');assert.ifError(run.error);assert.equal(run.signal,null);assert.equal(run.status,0);assert.ok(run.stderr.includes(`COMPLETE adversarial ${arm}`));
   const actual=run.stderr.split('\n').filter(l=>l.startsWith('FRAME ')).map(l=>l.split(' | '));const edges=run.stderr.split('\n').filter(l=>l.startsWith('EDGE '));const rows=expected.filter(r=>r.arm===arm);assert.equal(actual.length,rows.length);assert.equal(rows.length,phases.length);assert.equal(edges.length,7*rows.length);frames+=actual.length;
   for(const [i,fields] of actual.entries()){
    const phase=fields.shift(),request=fields.pop();assert.equal(phase,'FRAME '+phases[i]);const ids=request.match(/^a=(\d+) b=(\d+) revision=(\d+)$/);assert.ok(ids);assert.deepEqual(['a','b'].filter((n,j)=>ids[j+1]!=='0'),rows[i].held);
    const wanted=rows[i].frames.at(-1).frame,got=fields.join(''),independent=fields.slice(0,5).join(''),row={arm,i,phase,wanted,got};
    if(!wanted.startsWith(independent))controls.push(row);else if(got!==wanted)mismatches.push(row);
    if(mode==='native'){
     const selectedA=fields[1]==='ChooseA true';
     for(const [j,name] of ['both','outer','ordinary','nested','caught','branch','derived'].entries()){
      const edge=edges[i*7+j];assert.ok(edge.startsWith('EDGE '+phases[i]+' | '+name+' | '));assert.ok(edge.includes('ordinary=false'),'probe read was ordinary '+name);
      const wantedEdges={both:[true,true,false,false,false],outer:[false,false,false,false,false],ordinary:[true,true,false,false,false],nested:[false,false,false,false,true],caught:[true,false,false,false,false],branch:[selectedA,!selectedA,false,true,false],derived:[false,false,true,false,false]}[name];
      for(const [k,label] of ['a','b','derived','choose','verdict'].entries())assert.ok(edge.includes(` | ${label}=${wantedEdges[k]} | `),'wrong actual probe edge '+arm+' '+phase+' '+name+' '+label);
     }
    }
   }
  }
  assert.equal(frames,18);console.log('CONTROL_DIFFERENCES',JSON.stringify(controls,null,2));console.log('PROBE_DIFFERENCES',JSON.stringify(mismatches,null,2));assert.deepEqual(controls,[]);
  if(mode==='baseline'){assert.ok(mismatches.length>0);console.log('OBSERVED adversarial baseline probe differences',mismatches.length);}else{assert.deepEqual(mismatches,[]);console.log('PASS adversarial composite probe frames',frames);}
 }finally{rmSync(out,{recursive:true,force:true})}
}
