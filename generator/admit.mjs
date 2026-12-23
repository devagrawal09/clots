import {same,visit} from './markup.mjs';
import {keyedPlan} from './core/keyed.mjs';
import {generalKeyedPlan} from './core/keyed-general.mjs';
import {pureValue} from './core/keyed-proof.mjs';
import {claimAction,removeAction} from './validate.mjs';

// The store target owns claim and projection. External status requests never
// carry list effects. Prove all remaining write sites *before* extracting that
// one-action core, including the directly lowered delete and input setter.
export function admit(plan,ir,need) {
  const {loop,show,rowSource}=ir;
  const values=ir.row.flatMap(n=>n.ports.flatMap(p=>p.values??(p.value?[p.value]:[])));
  const row={attrs:rowSource.attrs,children:[{children:values}]};
  const proof={...plan,memos:plan.memos.slice(0,2)};
  if(ir.hosted) {
    const claim=claimAction(plan),remove=removeAction(plan);
    const signals=new Set(plan.sources.filter(s=>s.kind==='signal').map(s=>s.name));
    const drop=remove?.steps[0];
    if(drop) need(remove.params.length===1 && pureValue(drop.value.body,drop.value.param,remove.params),'unproven delete predicate or key order');
    visit([plan.markup,plan.actions.filter(a=>a!==claim)],e=>{
      if(e.op==='write') need(e===drop || (!e.path && signals.has(e.source)),'unproven store write outside the claim projection');
      if(e.op==='call') need(plan.actions.some(a=>a.name===e.action) && !e.prop,'unproven handler call');
      if(['optimistic','refresh','affects'].includes(e.op)) need(false,'unproven update '+e.op);
    });
    // Only length is a supported observation of the virtual list. Its value
    // is supplied by the keyed projection rather than a materialized array.
    for(const p of ir.root.flatMap(n=>n.ports)) if(p.values) {
      p.values=p.values.map(e=>structuredClone(e));
      visit(p.values,e=>{
        if(e.op==='length' && same(e.array,loop.each)) {
          delete e.array; e.op='read'; e.source='__visibleCount';
        }
      });
    }
    proof.actions=[claim];
    proof.markup=[];
  }
  // The core proves order over internal positive occurrence tokens.
  // Business-key homogeneity and uniqueness are validated before interning.
  proof.sources=plan.sources.map(source=>{
    if(source.kind!=='store') return source;
    const copy=structuredClone(source);
    copy.seed.fields[0].value.items.forEach((row,i)=>{row.fields.find(f=>f.key==='id').value.value=i+1;});
    return copy;
  });
  const keyed=keyedPlan(proof,loop,show,row);
  if(keyed) return {keyed,tier:keyed.pointMap?'point':'identity'};
  // Generic stock plans may have different field names and independent store
  // writes. Retain key/order admission, but no incremental predicate, overlay
  // or point-map assumptions when not every write can be accounted for.
  need(!ir.composed,'unproven For dependencies, handler writes or key-preserving map');
  const full=generalKeyedPlan(proof,loop,show,row);
  need(full,'unsupported For dependencies or non-key-preserving optimistic map');
  return {keyed:full,tier:'full'};
}
