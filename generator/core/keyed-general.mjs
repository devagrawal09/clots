// Admit only stateless sorted keyed rows, pure filters with the same input,
// and a key-preserving point map. Unknown expressions use ordinary lowering.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keyRead=(e,p)=>e?.op==='get' && e.key==='id' && e.object?.op==='local' && e.object.name===p;
function pure(e,param,outer) {
  switch(e?.op) {
    case 'local': return e.name===param || e.name===outer;
    case 'literal': case 'read': return true;
    case 'get': return e.object?.op==='local' && e.object.name===param;
    case 'not': return pure(e.value,param,outer);
    case 'cond': return [e.test,e.then,e.else].every(x=>pure(x,param,outer));
    case 'and': case 'or': case 'eq': case 'ne': case 'add':
    case 'lt': case 'gt': case 'le': case 'ge': return pure(e.left,param,outer) && pure(e.right,param,outer);
    default: return false;
  }
}
function reads(tree,fn,parent) {
  if (!tree || typeof tree!=='object') return;
  if (tree.op==='read') fn(tree.source,parent);
  for(const e of Object.values(tree)) reads(e,fn,tree);
}
export function generalKeyedPlan(plan,loop,show,row) {
  const [list,count]=plan.memos;
  if(plan.memos.length!==2 || list.value.op!=='filter' || count.value.op!=='length' || count.value.array.op!=='filter' ||
    !same(list.value.array,count.value.array.array) || loop.each.op!=='read' || loop.each.source!==list.name ||
    show.when?.op!=='gt' || show.when.left?.op!=='length' || !same(show.when.left.array,loop.each) || show.when.right?.value!==0) return;
  const filters=[list.value,count.value.array];
  if(!filters.every(f=>pure(f.body,f.param))) return;
  const seed=plan.sources.find(s=>s.kind==='store')?.seed.fields[0].value.items;
  let last=0;
  for(const item of seed) {
    const id=item.fields.find(x=>x.key==='id')?.value.value;
    if(!(id>last)) return;
    last=id;
  }
  const claim=plan.actions[0], guess=claim.steps[0], map=guess.updater?.body;
  const source=plan.sources.find(s=>s.name===guess.source);
  if(map) {
    const p=map.param, c=map.body;
    if(map.op!=='map' || map.array.op!=='local' || map.array.name!==guess.updater.param ||
      c.op!=='cond' || c.test.op!=='eq' || !keyRead(c.test.left,p) || c.test.right.op!=='local' || c.test.right.name!==claim.params[0] ||
      c.else.op!=='local' || c.else.name!==p || c.then.op!=='object' || !keyRead(c.then.fields.find(f=>f.key==='id')?.value,p) ||
      !c.then.fields.every(f=>pure(f.value,p,claim.params[0])) || list.value.array.op!=='read' || list.value.array.source!==guess.source) return;
  } else if(source?.seed.op!=='read' || list.value.array.op!=='get' || list.value.array.key!=='list') return;
  // The cache is the only consumer of the materialized list; no escaped
  // array or identity-sensitive action is allowed to observe length slots.
  let valid=true;
  reads([plan.actions,filters.map(f=>f.body)],n=>{if(n===list.name || n===count.name) valid=false;});
  const deps=new Map();
  for(const [index,tree] of [filters[0].body,filters[1].body,[row.attrs,row.children.map(n=>n.children)]].entries()) {
    const param=index===2?loop.item:filters[index].param;
    reads(tree,(n,parent)=>{
      if(!plan.sources.some(s=>s.name===n && ['signal','optimistic'].includes(s.kind))) valid=false;
      const d=deps.get(n)??{keyed:true,watch:new Set()};
      d.keyed &&= ['eq','ne'].includes(parent.op) && (keyRead(parent.left,param)||keyRead(parent.right,param));
      d.watch.add(['visible','count','row'][index]); deps.set(n,d);
    });
  }
  if(!valid) return;
  return {filters,map,list,count,deps};
}
