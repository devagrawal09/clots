import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {operations} from '../../frontend/reader/operations.ts';
import {readPlan} from '../../frontend/reader/read.ts';
import {regions} from '../../generator/engine/regions.mjs';
import {emitter} from '../../generator/engine/expressions.mjs';
import {generate} from '../../generator/engine/generate.mjs';
import {cases,controls,loweringDetails,source} from './cases.mjs';

const entry='/synthetic/operation.rx';
const describe=t=>!t?'absent':t.kind==='array'||t.kind==='optional'?`${t.kind}(${describe(t.item)})`:t.kind;
function receiver(e) {
  if(e.k==='call') return e.f.k==='member'?e.f.o:e.args[0];
  if(e.k==='member'||e.k==='index')return e.o;
  return undefined;
}
function name(e){
  if(e.k==='id')return e.name;
  if(e.k==='member')return name(e.o)+'.'+e.p;
}
function shape(op,e) {
  if(!op)return true;
  switch(op.form){
    case 'method':return e.k==='call'&&e.f.k==='member'&&e.f.p===op.name;
    case 'prelude':return e.k==='call'&&e.f.k==='id'&&e.f.name===op.name;
    case 'global':return e.k==='call'&&name(e.f)===op.name;
    case 'property':return e.k==='member'&&e.p===(op.name==='.field'?'quantity':op.name);
    case 'index':return e.k==='index';
    case 'binary':return e.k==='bin'&&e.op===op.name;
    case 'unary':return e.k==='un'&&e.op===(op.name==='negate'?'-':op.name);
    case 'syntax':
      switch(op.id){
        case 'value.conditional':return e.k==='if';
        case 'value.template':return e.k==='tpl';
        case 'optional.member':return e.k==='member'&&e.opt;
        case 'optional.index':return e.k==='index'&&e.opt;
        case 'optional.method':return e.k==='call'&&e.f.k==='member'&&e.f.opt;
        case 'list.literal':return e.k==='arr';
        case 'list.spread':return e.k==='arr'&&e.items.some(x=>x.k==='spread');
        case 'record.literal':return e.k==='rec';
        case 'record.spread':return e.k==='rec'&&e.fields.some(x=>x.spread);
        default:return false;
      }
    default:return false;
  }
}
function probe(id,c,op,expect){
  const authored=source(c);
  const report={id,form:op?.form??'control',domain:op?.receiver??'',declared:op?.refusal??'admitted',
    expected:expect,expression:c.expression,source:authored,expectedReceiver:c.receiver??null,expectedResult:c.result??null,typeGap:c.typeGap??null,
    reader:'not run',generator:'not run',verdict:'',actualReceiver:null,actualResult:null,actualDeclaration:null,ast:null,lowering:null,generatedSha256:null,diagnostic:null};
  let plan;
  try {
    plan=readPlan(entry,()=>authored); report.reader='accepted';
  } catch(error){
    report.reader='refused';report.diagnostic=String(error.message||error);
    if(expect==='accept')report.verdict='UNEXPECTED_READER_REFUSAL';
    else {
      const named=op&&report.diagnostic.includes('unsupported operation '+op.id+':');
      report.verdict=named?'EXPECTED_NAMED_REFUSAL':/ UNBOUND:| UNHANDLED_FAILURE:| IO_IN_REACTIVE:| STALE_OWN_READ:/.test(report.diagnostic)?'REFUSED_BY_RX_CHECKER':'REFUSED_OTHER_READER_CHECK';
    }
    return report;
  }
  try{
    const generated=generate(plan);
    report.generator='generated';report.generatedSha256=createHash('sha256').update(generated.code).digest('hex');
  }catch(error){
    report.generator='refused';report.diagnostic=String(error.message||error);
    report.verdict=expect==='accept'?'UNEXPECTED_GENERATOR_REFUSAL':'REFUSED_DURING_LOWERING';
    return report;
  }
  // Find the exact authored answer expression object in the checked plan;
  // then lower that object with its real lexical environment. A helper name
  // merely present globally in the runtime is not evidence of this operation.
  const {templates}=regions(plan);
  const app=plan.modules.get(entry).decls.find(d=>d.k==='component'&&d.name==='App');
  const answer=app?.decls.find(d=>d.k==='eq'&&d.name==='answer');
  const matched=templates.flatMap(r=>r.cells).find(cell=>cell.e===answer?.e);
  if(!answer||!matched){
    report.verdict=expect==='refuse'?'UNEXPECTED_ADMISSION':'LOWERING_EVIDENCE_MISSING';
    return report;
  }
  const e=answer.e;
  report.ast=e;report.actualResult=describe(plan.types.get(e));report.actualDeclaration=describe(plan.types.get(answer));
  const recv=receiver(e);
  report.actualReceiver=recv?describe(plan.types.get(recv)):null;
  report.shapeMatches=!!shape(op,e);
  try{
    const lines=[];
    const result=emitter(plan).expr(e,matched.env,lines);
    report.lowering=[...lines,'RESULT '+result].join('\n');
    report.markerMatches=!c.marker||report.lowering.includes(c.marker)&&(!c.notMarker||!report.lowering.includes(c.notMarker))&&(loweringDetails[id]??[]).every(m=>report.lowering.includes(m));
  }catch(error){
    report.verdict='LOWERING_EVIDENCE_ERROR';report.diagnostic=String(error.message||error);
    return report;
  }
  if(expect==='refuse')report.verdict='UNEXPECTED_ADMISSION';
  else if(!report.shapeMatches||!report.markerMatches)report.verdict='UNEXPECTED_LOWERING_SHAPE';
  else if(c.receiver&&c.receiver!==report.actualReceiver||c.result&&c.result!==report.actualResult)report.verdict='CHECKED_TYPE_DIFFERENCE';
  else report.verdict='CHECKED_AND_GENERATED';
  return report;
}
assert.equal(new Set(operations.map(x=>x.id)).size,operations.length);
assert.deepEqual(Object.keys(cases).sort(),operations.map(x=>x.id).sort(),'every declared inventory row needs one independent authored fixture');
const rows=[];
for(const op of operations){
  const row=probe(op.id,cases[op.id],op,op.refusal?'refuse':'accept');
  rows.push(row);
  console.log(row.id,row.verdict,row.actualReceiver??'',row.actualResult??'');
}
for(const [id,c] of controls){
  const row=probe('control: '+id,c,undefined,c.marker?'accept':'refuse');
  rows.push(row);
  console.log(row.id,row.verdict,row.actualReceiver??'',row.actualResult??'');
}
const counts={};for(const row of rows)counts[row.verdict]=(counts[row.verdict]??0)+1;
const knownGood=new Set(['CHECKED_AND_GENERATED','EXPECTED_NAMED_REFUSAL','REFUSED_BY_RX_CHECKER','REFUSED_OTHER_READER_CHECK','REFUSED_DURING_LOWERING']);
const unexpected=rows.filter(r=>!knownGood.has(r.verdict));
const args=process.argv.slice(2);
const outputArgs=args.filter(a=>a!=='--report');
assert.ok(outputArgs.length<=1&&!outputArgs.some(a=>a.startsWith('--')),'usage: check.mjs [output-directory] [--report]');
const out=outputArgs[0];
if(out){
  mkdirSync(out,{recursive:true});
  writeFileSync(join(out,'results.json'),JSON.stringify(rows,null,2)+'\n');
  const columns=['id','form','domain','declared','expected','expression','receiver','result','actualDeclaration','reader','generator','verdict','typeGap','diagnostic','generatedSha256'];
  const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  writeFileSync(join(out,'results.csv'),[columns.join(','),...rows.map(r=>columns.map(k=>quote(k==='receiver'?r.actualReceiver:k==='result'?r.actualResult:r[k])).join(','))].join('\n')+'\n');
  writeFileSync(join(out,'summary.json'),JSON.stringify({inventory:operations.length,controls:controls.length,counts,unexpected:unexpected.map(r=>r.id)},null,2)+'\n');
}
console.log(JSON.stringify({inventory:operations.length,controls:controls.length,counts},null,2));
// Report mode explicitly preserves unexpected admissions/types/lowering. A
// gate fails closed by default; use --report for a census that isn't a green claim.
if(unexpected.length&&!process.argv.includes('--report'))process.exitCode=1;
