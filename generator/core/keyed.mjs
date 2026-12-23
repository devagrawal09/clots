import {readFileSync} from 'node:fs';
import {proveWrites,pureValue} from './keyed-proof.mjs';
import {appendHeldProbes} from './held-probes.mjs';
const runtime=readFileSync(new URL('keyed.blood',import.meta.url),'utf8');
// Admit only stateless sorted keyed rows, pure filters with the same input,
// and a key-preserving point map. Unknown expressions use ordinary lowering.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keyRead=(e,p)=>e?.op==='get' && e.key==='id' && e.object?.op==='local' && e.object.name===p;
function reads(tree,fn,parent) {
  if (!tree || typeof tree!=='object') return;
  if (tree.op==='read') fn(tree.source,parent);
  for(const e of Object.values(tree)) reads(e,fn,tree);
}
export function keyedPlan(plan,loop,show,row) {
  const [list,count]=plan.memos;
  if(plan.memos.length!==2 || list.value.op!=='filter' || count.value.op!=='length' || count.value.array.op!=='filter' ||
    !same(list.value.array,count.value.array.array) || loop.each.op!=='read' || loop.each.source!==list.name ||
    show.when?.op!=='gt' || show.when.left?.op!=='length' || !same(show.when.left.array,loop.each) || show.when.right?.value!==0) return;
  const filters=[list.value,count.value.array];
  if(!filters.every(f=>pureValue(f.body,f.param,[],true))) return;
  const store=plan.sources.find(s=>s.kind==='store');
  const seed=store?.seed?.fields?.[0]?.value?.items;
  const isList=e=>e?.op==='get' && e.key==='list' && e.object?.op==='read' && e.object.source===store?.name;
  if(!Array.isArray(seed) || !proveWrites(plan,'id')) return;
  let last=0;
  for(const item of seed) {
    const id=item.fields?.find(x=>x.key==='id')?.value;
    if(id?.op!=='literal' || !Number.isSafeInteger(id.value) || id.value<=last) return;
    last=id.value;
  }
  const claim=plan.actions[0], guess=claim.steps[0], map=guess.updater?.body;
  const source=plan.sources.find(s=>s.name===guess.source);
  let pointMap;
  if(map) {
    // proveWrites has established purity AND key preservation, independently
    // of this narrower strength reduction. All other proven maps retain the
    // ordinary emitted map loop, then reconcile its result by handle and key.
    if(!isList(source?.seed) || map.array.op!=='local' || map.array.name!==guess.updater.param ||
       list.value.array.op!=='read' || list.value.array.source!==guess.source) return;
    const p=map.param, c=map.body;
    if(c.op==='cond' && c.test.op==='eq' && keyRead(c.test.left,p) && c.test.right.op==='local' &&
       c.test.right.name===claim.params[0] && c.else.op==='local' && c.else.name===p && c.then.op==='object') pointMap=map;
  } else if(source?.seed.op!=='read' || !isList(list.value.array)) return;
  // The cache is the only consumer of the materialized list; no escaped
  // array or identity-sensitive action is allowed to observe length slots.
  let valid=true;
  reads([plan.actions,filters.map(f=>f.body)],n=>{if(n===list.name || n===count.name) valid=false;});
  // Apart from the admitted Show and For, nobody may inspect the old
  // materialized array (the incremental path stores only its membership).
  reads(plan.markup,(n,parent)=>{if(n===list.name && parent!==loop && parent!==show.when.left) valid=false;});
  const deps=new Map();
  for(const [index,tree] of [filters[0].body,filters[1].body,[row.attrs,row.children.map(n=>n.kind==='text'?n.value:n.children)]].entries()) {
    const param=index===2?loop.item:filters[index].param;
    reads(tree,(n,parent)=>{
      if(!plan.sources.some(s=>s.name===n && ['signal','optimistic'].includes(s.kind))) valid=false;
      const d=deps.get(n)??{keyed:true,watch:new Set()};
      d.keyed &&= ['eq','ne'].includes(parent.op) && (keyRead(parent.left,param)||keyRead(parent.right,param));
      d.watch.add(['visible','count','row'][index]); deps.set(n,d);
    });
  }
  if(!valid) return;
  return {filters,pointMap,list,count,deps};
}
export function keyedSource(k,context,rows,header,other) {
  const {expr,slot,block,intern}=context;
  const body=[];
  const input=expr(k.filters[0].array,body,'0');
  const parts=[`priv fn input_list(mut g: Graph) -> Value ${block([...body,input])}`];
  for (const [i,f] of k.filters.entries()) {
    const lines=[];
    const value=expr(f.body,lines,'0',new Map([[f.param,'item']]));
    parts.push(`priv fn test_${i}(mut g: Graph, item: Value) -> bool ${block([...lines,`truth(${value})`])}`);
  }
  // Reads that matter only while a pending save holds the list back.
  appendHeldProbes(k,context,parts);
  const deps=[];
  for(const [name,d] of k.deps) {
    // Strict tagged equality with a positive numeric key can only flip at
    // an actual Num. Never coerce strings, booleans or absent values; a
    // type transition can invalidate the old key, the new key, or neither.
    const ops=d.keyed ? ['if g.nodes[id].value is .Num(old_key) { touch(mut g, old_key) }','if value is .Num(new_key) { touch(mut g, new_key) }'] : [...d.watch].map(w=>`g.all_${w} = true`);
    deps.push(`if id == ${slot(name)} ${block(ops)}`);
  }
  parts.push(`priv fn changed_cell(mut g: Graph, id: u64, value: Value) ${block(['let key = g.nodes[id].record_key','if key != 0 { touch(mut g, key) }',...deps])}`);
  const last=rows.at(-1);
  if(!last.startsWith('next.rows.push(')) throw Error('expected a row projection');
  parts.push(`priv fn project_item(mut g: Graph, item: Value) -> Row ${block([...rows.slice(0,-1),last.slice(15,-1)])}`);
  parts.push(`priv fn project_header(mut g: Graph, n: u64, count: i64) -> Page ${block([
    `g.nodes[${slot(k.count.name)}].value = .Num(count)`, 'let next = Page {}',...header,
    'next.show = n != 0',`if !next.show ${block(other)}`,'move next'])}`);
  return parts.join('\n')+'\n'+runtime.replaceAll('@KEY@',String(intern('id')));
}
