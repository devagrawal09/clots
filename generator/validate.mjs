import {same,visit} from './markup.mjs';
import {hostedList} from './sheet.mjs';
export function validate(plan,need,sheet) {
  visit(plan,e=>{
    if(e.name==='style' && e.value) need(false,'style and dynamic geometry are not supported');
    if(e.kind==='eval') need(false,'eval is not supported');
    if(e.kind==='component') need(false,'component expansion is not supported');
  });
  need(plan.markup.length===1 && plan.markup[0].tag==='section','expected one section root element');
  const store=plan.sources.find(s=>s.kind==='store');
  need(plan.sources.filter(s=>s.kind==='store').length===1 && store.seed.op==='object' && store.seed.fields[0]?.key==='list','expected one list store');
  need(![...plan.sources,...plan.memos].some(s=>['__nonempty','__visibleCount'].includes(s.name)),'reserved signal __nonempty');
  const issues=store?.seed.fields?.find(f=>f.key==='list')?.value.items;
  const [list,count]=plan.memos;
  need(list && list.value.op!=='map','unsupported For: expected a filtered store, not a direct store or mapped list');
  need(list?.value.op==='filter' && list.value.array.op==='read','cannot prove unique live keys (duplicate id or repeated reference) outside a filtered source');
  need(count?.value.op==='length' && count.value.array.op==='filter','expected filtered count memo');
  const hosted=hostedList(plan);
  const claim=claimAction(plan),append=hosted?undefined:plan.actions[1];
  const remove=hosted?removeAction(plan):plan.actions[2];
  need(hosted || plan.actions.length===1 || plan.actions.length===3,'unsupported synchronous actions');
  const lane=plan.sources.find(s=>s.name===list.value.array.source);
  need(lane?.kind==='optimistic' && same(lane.seed,{op:'get',object:{op:'read',source:store.name},key:'list'}),'cannot prove unique keys outside the optimistic list');
  need(claim?.steps[0]?.updater?.body.op==='map','expected optimistic key-preserving map');
  visit(claim.steps[0].updater.body,e=>need(e.op!=='read','optimistic map reads external state'));
  visit(plan,e=>{
    if(e.op==='write' && e.source===store.name) need(e.path?.[0]?.key,'whole store replacement can change row keys');
    if(e.op==='write' && e.source===store.name && e.path?.[0].key==='list') {
      need(e===append?.steps[0] || e===remove?.steps[0] || (e.path.length===3 && e.path[2].key && e.path[2].key!=='id'),'store write can change row key or order');
    }
  });
  if (!hosted && !append) return;
  const literal=value=>({op:'literal',value}),read=source=>({op:'read',source});
  need(sheet?.bindings,'missing composed list sheet bindings');
  if(!hosted || remove) need(remove?.steps[0]?.path?.length===1 && remove.steps[0].path[0].key==='list' && remove.steps[0].value?.op==='filter' && same(remove.steps[0].value.array,{op:'get',object:read(store.name),key:'list'}),'delete must preserve order; reorder unsupported');
  if(hosted) {
    // All writes of externally settled requests are scalar writes. The
    // actual collection effect is an explicit, separate host operation.
    for(const action of plan.actions) if(action!==claim && action!==remove) visit(action,e=>{
      if(e.op==='write') need(!e.path && plan.sources.some(s=>s.kind==='signal' && s.name===e.source),'unproven request write site');
    });
    return;
  }
  const {allocator,alternating}=sheet.bindings;
  const next=plan.sources.find(s=>s.name===allocator);
  const first=append.steps[0];
  need(next?.seed.value===issues.length+1 && append.steps.length===3 && !append.params.length && first.source===store.name && first.path?.length===2 && first.path[0].key==='list' &&
    same(first.path[1].index,{op:'length',array:{op:'get',object:read(store.name),key:'list'}}) && same(first.value.fields?.find(f=>f.key==='id')?.value,read(allocator)) &&
    append.steps[1].source===allocator && same(append.steps[1].value,{op:'add',left:read(allocator),right:literal(1)}) && append.steps[2].source===alternating,'append must allocate the next unique id');
  // The first New must not meet a starting row, and neither may a later one.
  need(issues.every(row=>row.fields.find(f=>f.key==='id')?.value.value<next?.seed.value),'the starting keys must all be smaller than the next id, or New issue would add a taken key');
  visit(plan,e=>{ if(e.op==='write' && e.source===allocator) need(e===append.steps[1],'unexpected nextId write: duplicate keys possible'); });
}

export function removeAction(plan) {
  return plan.actions.find(a=>a.steps[0]?.op==='write' && a.steps[0].path?.[0]?.key==='list' &&
    a.steps[0].value?.op==='filter');
}

export function claimAction(plan) {
  return hostedList(plan)?plan.actions.find(a=>a.steps[0]?.op==='optimistic'):plan.actions[0];
}
