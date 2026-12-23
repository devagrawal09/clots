// A row-producing expression preserves input order and shape iff every
// possible result is the item itself or a record with the same source key.
// No calls, nested collection builders, reactive reads or arbitrary locals.
export function pureValue(e,param,locals=[],allowRead=false) {
  const sub=x=>pureValue(x,param,locals,allowRead);
  switch(e?.op) {
    case 'local': return e.name===param || locals.includes(e.name);
    case 'literal': return true;
    case 'read': return allowRead;
    case 'get': return e.object?.op==='local' && e.object.name===param;
    case 'not': return sub(e.value);
    case 'cond': return [e.test,e.then,e.else].every(sub);
    case 'and': case 'or': case 'eq': case 'ne': case 'add':
    case 'lt': case 'gt': case 'le': case 'ge': return sub(e.left) && sub(e.right);
    default: return false;
  }
}
// The business key is the field passed by the live row to the optimistic
// action. Reject ambiguous/missing payloads; never guess from a field name.
export function rowKey(plan) {
  const claims=plan.actions.filter(a=>a.steps?.some(s=>s.op==='optimistic'));
  if(claims.length!==1) return;
  const keys=new Set();
  function visit(x,item) {
    if(!x || typeof x!=='object') return;
    if(x.kind==='for') item=x.item;
    if(item && x.op==='call' && x.action===claims[0].name) {
      const arg=x.args?.[0];
      keys.add(x.args?.length===1 && arg?.op==='get' && arg.object?.op==='local' && arg.object.name===item ? arg.key : undefined);
    }
    for(const child of Object.values(x)) visit(child,item);
  }
  visit(plan.markup);
  if(keys.size===1) return [...keys][0];
}
export function pureMapper(map,locals,required,key) {
  if(map?.op!=='map' || !key || !required?.includes(key)) return false;
  const p=map.param;
  function row(e) {
    if(e.op==='local') return e.name===p;
    if(e.op==='cond') return pureValue(e.test,p,locals) && row(e.then) && row(e.else);
    if(e.op!=='object') return false;
    const id=e.fields.find(f=>f.key===key)?.value;
    return id?.op==='get' && id.key===key && id.object?.op==='local' && id.object.name===p &&
      required.every(k=>e.fields.some(f=>f.key===k)) && e.fields.every(f=>pureValue(f.value,p,locals));
  }
  return row(map.body);
}
// Every Step-bearing slot must be admitted independently. Never infer the
// writes of a button from its title, role or the shape of a sibling action.
// Paths are capabilities: only these precise statement objects can mutate
// the store. No index replacement, ID assignment or unknown escape is safe.
export function proveWrites(plan,key=rowKey(plan)) {
  if(!key) return false;
  const [claim,add,remove]=plan.actions;
  if(!claim || ![1,3,5].includes(plan.actions.length) || plan.components?.length || plan.bindings?.length) return false;
  const stores=plan.sources.filter(s=>s.kind==='store');
  if(stores.length!==1) return false;
  const store=stores[0], signals=new Set(plan.sources.filter(s=>s.kind==='signal').map(s=>s.name));
  const collection=store.seed?.fields?.[0]?.key;
  if(!collection || store.seed.fields.length!==1) return false;
  const isList=e=>e?.op==='get' && e.key===collection && e.object?.op==='read' && e.object.source===store.name;
  const [guess,attempt]=claim.steps;
  if(claim.steps.length!==2 || guess?.op!=='optimistic' || attempt?.op!=='try') return false;
  const paths=new Set();
  const required=store.seed?.fields?.[0]?.value?.items?.[0]?.fields?.map(f=>f.key);
  if(!required?.includes(key)) return false;
  if(guess.updater && !pureMapper(guess.updater.body,claim.params,required,key)) return false;
  function preservesList(e,locals) {
    if(isList(e)) return true;
    if(e?.op==='map') return pureMapper(e,locals,required,key) && preservesList(e.array,locals);
    if(e?.op==='filter') return pureValue(e.body,e.param,locals) && preservesList(e.array,locals);
    return false;
  }
  const hostArms=new Set();
  if(plan.actions.length===5) {
    for(const action of [add,...plan.actions.slice(3)]) {
      const arm=action.steps[0];
      if(action.steps.length!==1 || arm.op!=='try' || arm.body.length!==2 || arm.body[0].op!=='await' ||
         arm.body[1].op!=='write' || arm.body[1].value.op!=='local' || arm.body[1].value.name!==arm.body[0].bind ||
         arm.catch.length!==1 || arm.catch[0].op!=='write' || arm.catch[0].source!==arm.body[1].source) return false;
      hostArms.add(arm);
    }
  }
  if(plan.actions.length>1) {
    // Delete returns an order-preserving subsequence of existing handles.
    const drop=remove.steps[0];
    if(drop?.op!=='write' || drop.path?.length!==1 || drop.path[0].key!==collection ||
       drop.value.op!=='filter' || !preservesList(drop.value,remove.params)) return false;
    paths.add(drop);
    // The Add action's length index is not supported here: the
    // generator refuses such an action by name and never emits it.
    if(!hostArms.size) {
      const insert=add.steps[0];
      if(insert?.op!=='write' || insert.path?.length!==2 || insert.path[0].key!==collection ||
        insert.path[1].index?.op!=='length' || !isList(insert.path[1].index.array)) return false;
      paths.add(insert);
    }
  }
  // A committed update to an existing non-key field has its cell tagged by
  // test_item. A detached record cannot affect membership until reinserted.
  for(const step of [...attempt.body,...attempt.catch]) {
    const path=step.path;
    const locals=attempt.body.includes(step)?[...claim.params,attempt.body[0].bind]:claim.params;
    if(step.op==='write' && path?.length===1 && path[0].key===collection && preservesList(step.value,locals)) paths.add(step);
    if(step.op==='write' && path?.length===3 && path[0].key===collection && path[1].index &&
       path[2].key!==key && required.includes(path[2].key)) paths.add(step);
  }
  function stepOK(s) {
    switch(s?.op) {
      case 'write': return s.path ? paths.has(s) && s.source===store.name : signals.has(s.source);
      case 'optimistic': return s===guess && !s.path && plan.sources.some(x=>x.name===s.source && x.kind==='optimistic');
      case 'try': return (s===attempt || hostArms.has(s)) && s.body.every(stepOK) && s.catch.every(stepOK);
      case 'await': return s===attempt.body[0] || [...hostArms].some(a=>a.body[0]===s);
      case 'call': return !('prop' in s) && plan.actions.some(a=>a.name===s.action);
      default: return false; // refresh, affects, new schema forms
    }
  }
  // Walk all event/attribute/callback positions, not only visible elements.
  function allSites(x) {
    if(!x || typeof x!=='object') return true;
    if(x.kind==='eval' || x.kind==='component' || x.op==='eval' || x.op==='prop') return false;
    if('steps' in x && (!Array.isArray(x.steps) || !x.steps.every(stepOK))) return false;
    if(['write','optimistic','try','await','call','refresh','affects'].includes(x.op) && !stepOK(x)) return false;
    return Object.values(x).every(allSites);
  }
  return allSites(plan);
}
