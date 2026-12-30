import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readPlan} from '../../frontend/reader/read.ts';
import {generate} from '../../generator/engine/generate.mjs';
import {loadModules} from '../../frontend/upstream/ref/src/modules.ts';
import {checkModules} from '../../frontend/upstream/ref/src/check.ts';

const entry='/synthetic/feature.rx';
const base=x=>'export default component App() {\n'+x+'\n}';
const boundary=x=>'{errored fallback(e) {<text value={e.message}/>} {{loading fallback {<text value="wait"/>} {<text value={'+x+'}/>}}}}';
const imports='import { read } from "./api"\n';
const api=source=>({'/synthetic/api.d.rx':source});
const numberApi=api('export pure fn read(): Promise<number>');
const readNumber=base('n=await read()\n'+boundary('str(n)'));
const cases=[
  // [name, exact authored source, virtual files, expected upstream code (null=accepted), stage, exact diagnostic substring or expected host names]
  ['component-control','component Leaf(props: {name:string}) { <text value={props.name}/> }\n'+base('<Leaf name="ok"/>'),{},null,'generate',[]],
  ['recursive-component','component Node(props: {n:number}) { {if props.n > 0 { <Node n={props.n-1}/> } else { <text value="end"/> }} }\n'+base('<Node n={2}/>'),{},null,'reader','recursive-component: Node'],
  ['direct-call',base('fn inc(n:number) => n+1\nn=inc(2)\n<text value={str(n)}/>'),{},null,'generate',[]],
  ['higher-order',base('type Fn = (n:number)=>number\nfn apply(f:Fn,n:number) => f(n)\nn=apply(x=>x+1,2)\n<text value={str(n)}/>'),{},null,'generator','clots: call f'],
  ['dynamic-call',base('source yes:=true\nfn inc(n:number)=>n+1\nfn dec(n:number)=>n-1\nf=yes ? inc : dec\nn=f(2)\n<text value={str(n)}/>'),{},null,'generator','clots: call f'],
  ['callback-prop','component Child(props: {run:()=>void}) { <button label="Go" onActivate={props.run}/> }\n'+base('source n:=0\naction inc(){n:=n+1}\n<Child run={inc}/>'),{},null,'generate',[]],
  ['indirect-callback',base('source n:=0\naction inc(){n:=n+1}\nx={run:inc}\n<button label="Go" onActivate={x.run}/>'),{},null,'generator','expected native event callback'],
  ['async-host',imports+readNumber,numberApi,null,'generate',['read']],
  ['sync-host',imports+base('n=read()\n<text value={str(n)}/>'),api('export pure fn read(): number'),null,'generator','synchronous imported host call: read; use await'],
  ['missing-host-declaration',imports+base('n=read()\n<text value={str(n)}/>'),{},'IO_IN_REACTIVE','reader','missing-host-declaration: ./api'],
  ['missing-export',imports+base('<text value="unused"/>'),api('export pure fn other(): Promise<number>'),'NOT_EXPORTED','reader','NOT_EXPORTED:'],
  ['host-record',imports+base('n=await read()\n'+boundary('str(n.value)')),api('export pure fn read(): Promise<{value:number}>'),null,'generate',['read']],
  ['host-function-result',imports+base('<text value="unused"/>'),api('export pure fn read(): Promise<(x:number)=>number>'),null,'reader','invalid-host-wire-type: read'],
  ['host-index-signature',imports+base('<text value="unused"/>'),api('export pure fn read(): Promise<{[key:string]:number}>'),null,'reader','invalid-host-wire-type: read'],
  ['host-nested-function',imports+base('<text value="unused"/>'),api('export type Thing = {x:number; run: (x:number)=>number}\nexport pure fn read(): Promise<Thing>'),null,'reader','invalid-host-wire-type: read'],
  ['host-unknown-result',imports+base('<text value="unused"/>'),api('export pure fn read(): Promise<unknown>'),null,'reader','invalid-host-wire-type: read'],
  ['host-alias','import { read, read as other } from "./api"\n'+base('<text value="unused"/>'),numberApi,null,'generate',['read']],
  ['host-ambiguous',imports+'import { read as other } from "./other"\n'+base('<text value="unused"/>'),{...numberApi,'/synthetic/other.d.rx':'export pure fn read(): Promise<number>'},null,'generator','host ABI ambiguous method read: /synthetic/api.d.rx and /synthetic/other.d.rx'],
  ['host-reserved-name','import { match as read } from "./api"\n'+base('<text value="unused"/>'),api('export pure fn match(): Promise<number>'),null,'generator','host ABI unsupported method name match'],
  ['host-variant-collision','import { read, Read } from "./api"\n'+base('<text value="unused"/>'),api('export pure fn read(): Promise<number>\nexport pure fn Read(): Promise<number>'),null,'generator','host ABI duplicate method variant Read (Read)'],
  ['optional-source',base('source value: number | undefined := 1\n<text value={str(value ?? 0)}/>'),{},null,'generate',[]],
  ['ambiguous-source',base('source value: number | string := 1\n<text value={str(value)}/>'),{},null,'reader','unknown-type: value'],
  ['any-source',base('source v: any := 1\n<text value="unused"/>'),{},null,'reader','unknown-type: v'],
  // Record unions can be represented by the reader. This is observed admission,
  // not evidence of complete general union lowering or native behavior.
  ['record-union-admitted',base('source v: {kind:"a",n:number} | {kind:"b",s:string} := {kind:"a",n:1}\n<text value="unused"/>'),{},null,'generate',[]],
  ['ordinary-memo',base('source n:=1\nm=n+1\n<text value={str(m)}/>'),{},null,'generate',[]],
  ['deferred-memo',base('source n:=1\ndeferred m=n+1\n<text value={str(m)}/>'),{},null,'reader','unsupported deferred-memo: m'],
  ['previous-instant',base('source n:=1\nm=pre n\n<text value={str(m)}/>'),{},null,'reader','unsupported previous-instant read (pre): n'],
  ['context-declaration','context count: number = 1\n'+base('n=use count\n<text value={str(n)}/>'),{},null,'reader','unsupported context: count'],
  ['ref-param',base('fn read(ref x:number) => x\nsource n:=1\nm=read(n)\n<text value={str(m)}/>'),{},null,'reader','unsupported ref-parameter: read'],
  ['error-class','error Missing(id:number) => "missing"\n'+base('<text value="ok"/>'),{},null,'reader','unsupported error class: Missing'],
  ['server-function','server fn read(): number {return 1}\n'+base('<text value="ok"/>'),{},null,'reader','unsupported server function: read'],
  ['anonymous-server',base('f=server fn() {return 1}\n<text value="ok"/>'),{},null,'reader','unsupported anonymous server function'],
  ['runtime-eval',base('n=eval("2")\n<text value={str(n)}/>'),{},'UNBOUND','reader','unsupported runtime-eval: eval'],
  ['stream-await-action',imports+base('source n := 0\naction run(){try {let x=await* read();n:=x} catch(e){}}\n<button label="Go" onActivate={()=>{run()}}/>'),api('export pure fn read(): AsyncIterable<number>'),null,'reader','unsupported await-stream'],
  ['await-local',base('fn one()=>1\nn=await one()\n'+boundary('str(n)')),{},null,'generator','await expects an imported host call'],
  ['effect-control',base('source n:=1\nsource m:=0\neffect(n){m:=$0}\n<text value={str(m)}/>'),{},null,'generate',[]],
  ['effect-await',imports+base('source n:=1\neffect(n){let x=await read()}\n<text value={str(n)}/>'),numberApi,null,'reader','unsupported await in effect'],
  ['record-spread',base('source x: {n:number} := {n:1}\ny={...x,n:2}\n<text value={str(y.n)}/>'),{},null,'generate',[]],
  ['draft',base('source x: {n:number} := {n:1}\ny=draft(x) {d.n:=2}\n<text value={str(y.n)}/>'),{},null,'reader','unsupported draft block'],
  ['native-box',base('<box><text value="hello"/></box>'),{},null,'generate',[]],
  ['css-map',base('css=<style>.a { color: red; }</style>\n<text value="ok"/>'),{},null,'reader','unsupported CSS style map'],
  ['css-element',base('<style>.a { color:red; }</style>'),{},null,'reader','unsupported CSS style element'],
  ['portal',base('portal {<text value="popup"/>}'),{},null,'reader','unsupported portal'],
  ['literal-text',base('<box>hello</box>'),{},null,'reader','unsupported literal text outside native <text value={...}>'],
  ['upstream-unbound',base('n=notDeclared(1)\n<text value={str(n)}/>'),{},'UNBOUND','reader','UNBOUND:'],
];

const results=[];
for(const [id,source,files,expectedUpstream,expectedStage,expect] of cases){
  const read=p=>p===entry?source:files[p];
  const r={id,source,files,upstream:[],upstreamException:null,reader:null,generator:null,hostNames:null,generatedSha256:null,expectedUpstream,expectedStage,expect};
  try {
    const {diags}=checkModules(loadModules(entry,read));
    r.upstream=diags.map(d=>({code:d.code,message:d.msg}));
  }catch(error){r.upstreamException=String(error.message??error)}
  let plan;
  try{plan=readPlan(entry,read)}catch(error){r.reader=String(error.message??error)}
  if(plan)try{
    const g=generate(plan);
    r.hostNames=g.hosts.map(h=>h.name);
    r.generatedSha256=createHash('sha256').update(g.code).digest('hex');
  }catch(error){r.generator=String(error.message??error)}
  r.stage=r.reader?'reader':r.generator?'generator':'generate';
  const rxOk=!r.upstreamException && (expectedUpstream ? r.upstream.some(d=>d.code===expectedUpstream) : r.upstream.length===0);
  const matching=r.stage===expectedStage&&(expectedStage==='generate'
    ? JSON.stringify(r.hostNames)===JSON.stringify(expect)
    : (r.reader??r.generator??'').includes(expect));
  r.verdict=!rxOk?'UNEXPECTED_RX_DIAGNOSTIC':!matching?(r.stage==='generate'?'UNEXPECTED_ADMISSION':'UNEXPECTED_CLots_DIAGNOSTIC')
    : expectedStage==='generate'?'GENERATED'
    : expectedUpstream?'UPSTREAM_ALREADY_REJECTS':'CLOTS_NAMED_REFUSAL';
  results.push(r);
  console.log(JSON.stringify(r));
}
const counts={};
for(const row of results) counts[row.verdict]=(counts[row.verdict]??0)+1;
console.log(JSON.stringify({cases:results.length,counts}));
assert.ok(!results.some(r=>r.verdict.startsWith('UNEXPECTED')), 'Unexpected admission, refusal, or RX diagnostic');
