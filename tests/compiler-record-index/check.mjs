import assert from 'node:assert/strict';
import{createHash}from'node:crypto';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
const e='/synthetic/entry.rx';
const base=(body,decls='')=>decls+'\nexport default component App(){\n'+body+'\n}';
const rec='source rec := {n:1,m:2,s:"x",b:true}\nsource key:string := "n"\n';
const read='candidate=rec[key]\n';
const rows=[
 ['broad-direct-number',base(rec+'answer:number=rec[key]\n<text value={str(answer)}/>'),'refuse','RX type mismatch in memo answer'],
 ['broad-memo-number',base(rec+read+'answer:number=candidate\n<text value={str(answer)}/>'),'refuse','RX type mismatch in memo answer'],
 ['broad-typed-call',base(rec+read+'fn inc(n:number):number=>n+1\nanswer=inc(candidate)\n<text value={str(answer)}/>'),'refuse','unknown'],
 ['broad-typed-write',base(rec+read+'source saved:number :=0\n<button label="Save" onActivate={()=>{saved:=candidate}}/>'),'refuse','unknown'],
 ['broad-typed-host', 'import { save } from "./api"\n'+base(rec+read+'action send(){try {await save(candidate)} catch(e){}} \n<button label="Save" onActivate={()=>{send()}}/>'),'refuse','unknown',{'/synthetic/api.d.rx':'export fn save(n:number): Promise<void>'}],
 ['broad-nested',base(rec+'candidate=rec[key].n\n<text value={str(candidate)}/>'),'refuse','unknown'],
 ['unknown-direct',base(rec+read+'<text value={str(candidate)}/>'),'generate','candidate:unknown'],
 ['number-literal-guard',base(rec+read+'answer:number=candidate==1 ? candidate : 0\n<text value={str(answer)}/>'),'generate','answer:number'],
 ['string-literal-guard',base(rec+read+'answer:string=candidate=="x" ? candidate : "none"\n<text value={answer}/>'),'generate','answer:string'],
 ['literal-key',base(rec+'answer:number=rec["n"]\n<text value={str(answer)}/>'),'generate','answer:number'],
 ['known-key-union',base('source rec := {n:1,m:2}\nsource key:"n" | "m" := "n"\nanswer:number=rec[key]\n<text value={str(answer)}/>'),'generate','answer:number'],
 ['key-guard',base(rec+'answer:number=key=="n" ? rec[key] : 0\n<text value={str(answer)}/>'),'generate','answer:number'],
 ['mixed-key-to-number',base('source rec := {n:1,s:"x"}\nsource key:"n" | "s" := "n"\nanswer:number=rec[key]\n<text value={str(answer)}/>'),'refuse','RX type mismatch in memo answer'],
 ['mixed-key-literal-guard',base('source rec := {n:1,s:"x"}\nsource key:"n" | "s" := "n"\ncandidate=rec[key]\nanswer:number=candidate==1 ? candidate : 0\n<text value={str(answer)}/>'),'generate','answer:number'],
 ['optional-record-index',base('source rec:{n:number,s:string} | undefined := {n:1,s:"x"}\nsource key:string := "n"\ncandidate=rec?.[key]\n<text value={str(candidate)}/>'),'generate','candidate:unknown'],
 ['inferred-props',base(rec+'<Reader rec={rec} key={key}/>','component Reader(props) {candidate=props.rec[props.key]\n<text value={str(candidate)}/>}'),'generate','candidate:unknown'],
 ['inferred-props-concrete',base(rec+'<Reader rec={rec} key={key}/>','component Reader(props) {answer:number=props.rec[props.key]\n<text value={str(answer)}/>}'),'refuse','RX type mismatch in memo answer'],
 ['inferred-props-key-literal',base('source rec := {n:1}\n<Reader rec={rec} key="n"/>','component Reader(props) {answer:number=props.rec[props.key]\n<text value={str(answer)}/>}'),'generate','answer:number'],
 ['untyped-receiver',base('fn pick(o,k)=>o[k]\nsource rec:={n:1}\nanswer=pick(rec,"n")\n<text value={str(answer)}/>'),'refuse','requires a checked list, string or record receiver'],
 ['typed-iteration',base('source rows:={n:1}\nsource xs: number[] := [1,2]\nys=xs.map(n=>n+1)\n<box>{for n in ys {<text value={str(n)}/>}}</box>'),'generate','ys:array'],
 ['index-key-write',base(rec+read+'source xs:number[] := [1,2]\n<button label="Save" onActivate={()=>{xs[rec[key]]:=3}}/>'),'refuse','unknown'],
 ["mixed-inferred-props","component Child(props){<text value={str(props.value)}/>}\nexport default component App(){source rec:={n:1,s:\"x\",b:true}\nsource key:string:=\"n\"\n<box><Child value={rec.n}/><Child value={rec[key]}/></box>}","refuse","unknown"],
 ["unknown-only-props","component Child(props){<text value={str(props.value)}/>}\nexport default component App(){source rec:={n:1,s:\"x\",b:true}\nsource key:string:=\"n\"\n<Child value={rec[key]}/>}","generate","rec:record"],
 ["bool-guard","export default component App(){source rec:={n:1,s:\"x\",b:true}\nsource key:string:=\"n\"\ncandidate=rec[key]\nanswer:boolean=candidate==true ? candidate : false\n<text value={str(answer)}/>}","generate","answer:boolean"],
 ["optional-concrete","export default component App(){source rec:{n:number}|undefined := {n:1}\nsource key:string := \"n\"\nanswer:number=rec?.[key]\n<text value={str(answer)}/>}","refuse","unknown"],
 ["nested-wrapper","export default component App(){source rec:={n:{x:1}}\nsource keys:={k:\"n\"}\nsource key:string:=\"k\"\nanswer=rec[keys[key]]\n<text value={str(answer)}/>}","refuse","unknown"],
];
const result=[];
for(const [id,source,want,marker,files={}] of rows){
 let plan,gen,diagnostic;try{plan=readPlan(e,p=>p===e?source:files[p]);gen=generate(plan)}catch(x){diagnostic=x.message}
 const checks=plan?.modules.get(e)?.decls.filter(d=>d.k==='component').flatMap(d=>d.decls.filter(d=>d.k==='eq'||d.k==='source').map(d=>[d.name,plan.types.get(d)?.kind,plan.types.get(d.e??d.init)?.kind]))??[];
 const indexTypes=plan?[...plan.types.entries()].filter(([key])=>key?.k==='index').map(([key,type])=>type.kind):[];
 const row={id,actual:gen?'generate':'refuse',checks,indexTypes,diagnostic:diagnostic??null,sha:gen?createHash('sha256').update(gen.code).digest('hex'):null,want,marker};
 result.push(row);console.log(JSON.stringify(row));
 assert.equal(row.actual,want,id);
 if(want==='refuse')assert.ok(row.diagnostic?.includes(marker),`${id}: ${row.diagnostic}`);
 else {
   const [name,kind]=marker.split(':');
   assert.ok(checks.some(([n,decl,expr])=>n===name&&decl===kind&&expr===kind),`${id}: ${JSON.stringify(checks)}`);
   assert.doesNotMatch(gen.code,/unknownIndex\(/,'synthetic checking helper must not be emitted');
   if(id!=='typed-iteration')assert.match(gen.code,/record_item\(mut app\.heap,/,'actual native record lookup');
   if(['unknown-direct','number-literal-guard','string-literal-guard','bool-guard','optional-record-index','inferred-props','unknown-only-props'].includes(id))
     assert.ok(indexTypes.includes('unknown'),id+' checked index result must remain unknown');
   if(['literal-key','known-key-union','key-guard','inferred-props-key-literal'].includes(id))
     assert.ok(indexTypes.includes('number'),id+' known field type must remain number');
 }
}

console.log(JSON.stringify({cases:result.length,generated:result.filter(r=>r.actual==='generate').length,refused:result.filter(r=>r.actual==='refuse').length}));

