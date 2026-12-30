import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
const entry='/synthetic/app.rx';
// Each fresh component checks the actual authored RX source. Expected kinds
// concern the checked plan, not a helper's name or an assumed runtime value.
const rows=[
  ["list-inferred","source xs:number[] := [1,2]\nsource i:=0\nanswer=xs[i]","optional(number)","optional(number)"],
  ["list-required","source xs:number[] := [1,2]\nsource i:=0\nanswer:number=xs[i]","refuse","Type 'number | undefined'"],
  ["list-literal-required","source xs:number[] := [1,2]\nanswer:number=xs[0]","refuse","Type 'number | undefined'"],
  ["string-inferred","source word:string := \"ab\"\nsource i:=0\nanswer=word[i]","optional(string)","optional(string)"],
  ["string-required","source word:string := \"ab\"\nsource i:=0\nanswer:string=word[i]","refuse","Type 'string | undefined'"],
  ["string-literal-required","source word:string := \"ab\"\nanswer:string=word[0]","refuse","Type 'string | undefined'"],
  ["list-coalesce","source xs:number[] := [1,2]\nsource i:=0\nanswer:number=xs[i]??-1","number","optional(number)"],
  ["string-coalesce","source word:string := \"ab\"\nsource i:=0\nanswer:string=word[i]??\"none\"","string","optional(string)"],
  ["list-guard","source xs:number[] := [1,2]\nsource i:=0\ncandidate=xs[i]\nanswer:number=candidate==undefined ? 0 : candidate","number","optional(number)"],
  ["string-guard","source word:string := \"ab\"\nsource i:=0\ncandidate=word[i]\nanswer:string=candidate==undefined ? \"none\" : candidate","string","optional(string)"],
  ["list-at","source xs:number[] := [1,2]\nsource i:=0\nanswer=xs.at(i)","optional(number)"],
  ["tuple","source xs:[number,string] := [1,\"a\"]\nanswer:number=xs[0]","number","number"],
  ["tuple-oob","source xs:[number,string] := [1,\"a\"]\nanswer=xs[2]","refuse","Tuple type"],
  ["array-const","xs=[1,2]\nanswer:number=xs[0]","refuse","Type 'number | undefined'"],
  ["string-const","word=\"ab\"\nanswer:string=word[0]","refuse","Type 'string | undefined'"],
  ["map","source xs:number[] := [1,2]\nanswer=xs.map(n=>n+1)","array(number)"],
  ["map-index","source xs:number[] := [1,2]\nanswer=xs.map((n,i)=>xs[i]+1)","refuse","Object is possibly 'undefined'"],
  ["write","source xs:number[] := [1,2]\nsource i:=0\nanswer=xs\n<button label=\"Save\" onActivate={()=>{xs[i]:=3}}/>","array(number)"],
  ["write-guarded","source xs:number[] := [1,2]\nsource i:=0\nanswer=xs\n<button label=\"Save\" onActivate={()=>{xs[i]:=(xs[i]??0)+3}}/>","array(number)","optional(number)"],
  ["record-known","source rec := {a:1,b:2}\nanswer:number=rec[\"a\"]","number","number"],
  ["record-union","source rec := {a:1,b:2}\nsource key:\"a\"|\"b\":=\"a\"\nanswer:number=rec[key]","number","number"],
  ["record-broad","source rec := {a:1,b:2}\nsource key:string:=\"a\"\nanswer=rec[key]","unknown","unknown"],
  ["record-broad-required","source rec := {a:1,b:2}\nsource key:string:=\"a\"\nanswer:number=rec[key]","refuse","Type 'unknown'"],
  ["loop","source xs:number[] := [1,2]\nanswer=xs\n<box>{for n in xs {<text value={str(n+1)}/>}}</box>","array(number)"],
  ["list-optional-index","source xs:number[]|undefined := [1,2]\nsource i:=0\nanswer=xs?.[i]","optional(number)","optional(number)"],
  ["callback-array-guard","source xs:number[] := [1,2]\nanswer=xs.map((n,i)=>xs[i]??0)","array(number)","optional(number)"],
  ["list-typed-call","source xs:number[] := [1,2]\nsource i:=0\nfn inc(n:number):number=>n+1\nanswer=inc(xs[i])","refuse","Argument of type 'number | undefined'"],
  ["string-typed-call","source word:string := \"ab\"\nsource i:=0\nanswer=word[i].toUpperCase()","refuse","Object is possibly 'undefined'"],
  ["list-typed-write","source xs:number[] := [1,2]\nsource i:=0\nsource saved:number:=0\nanswer=saved\n<button label=\"Save\" onActivate={()=>{saved:=xs[i]}}/>","refuse","RX type mismatch in write to saved"],
  ["nested-unchecked-write","source xs:={rows:[{n:1},{n:2}]}\nsource i:=0\nanswer=xs\n<button label=\"Save\" onActivate={()=>{xs.rows[i].n:=3}}/>","refuse","Object is possibly 'undefined'"],
  ["nested-guarded-write","source xs:={rows:[{n:1},{n:2}]}\nsource i:=0\nanswer=xs\n<button label=\"Save\" onActivate={()=>{let j=i;if (xs.rows[j] != undefined) {xs.rows[j].n:=3}}}/>","record","optional(record)"],
  ["list-length-guard","source xs:number[] := [1,2]\nsource i:=0\nanswer:number=i>=0 && i<xs.length ? xs[i] : -1","refuse","Type 'number | undefined'"],
  ["explicit-index-signature","source rec:Record<string,number> := {n:1}\nsource key:string:=\"x\"\nanswer=rec[key]","refuse","unknown-type: rec"],
  ["explicit-index-signature-required","source rec:Record<string,number> := {n:1}\nsource key:string:=\"x\"\nanswer:number=rec[key]","refuse","Type 'number | undefined'"],
  ["tuple-dynamic","source xs:[number,number] := [1,2]\nsource i:=0\nanswer=xs[i]","optional(number)","optional(number)"],
  ["tuple-dynamic-required","source xs:[number,number] := [1,2]\nsource i:=0\nanswer:number=xs[i]","refuse","Type 'number | undefined'"]
];
const desc=t=>t?.kind==='optional'||t?.kind==='array'?t.kind+'('+desc(t.item)+')':t?.kind;
let generated=0, refused=0;
for(const [id,body,want,marker] of rows){
  const source='export default component App(){\n'+body+'\n<text value={str(answer)}/>\n}';
  let plan,gen,error;
  try{plan=readPlan(entry,x=>x===entry?source:undefined);gen=generate(plan)}
  catch(e){error=String(e.message??e)}
  if(want==='refuse'){
    assert.ok(error?.includes(marker),id+': '+error);
    assert.equal(gen,undefined,id);
    refused++;
    console.log(JSON.stringify({id,actual:'refused',error}));
  }else{
    assert.ok(gen,id+': '+error);
    const d=plan.modules.get(entry).decls.find(d=>d.name==='App').decls.find(d=>d.name==='answer');
    assert.equal(desc(plan.types.get(d)),want,id);
    assert.equal(desc(plan.types.get(d.e)),want,id+' expression');
    const indices=[...plan.types.entries()].filter(([k])=>k?.k==='index').map(([k,t])=>desc(t));
    if(marker)assert.ok(indices.includes(marker),id+': '+JSON.stringify(indices));
    generated++;
    console.log(JSON.stringify({id,actual:'generated',result:want,indices,sha:createHash('sha256').update(gen.code).digest('hex')}));
  }
}
console.log(JSON.stringify({cases:rows.length,generated,refused}));
