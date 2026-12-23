import {expressions, native, same, scalar} from './plain-expr.mjs';

const refusal='keyed memo project is unsupported';
const local=name=>({op:'local',name});

// A keyed RX map is a distinct view of the source records, not another
// writable list. Its only supported consumer is the one live For (possibly
// through a plain memo alias). The preflight admits the tag for ordinary
// plans, so every other placement must be refused here, dead memos included.
export function projectedFor(plan,loop,options,need) {
  const projects=plan.memos.filter(m=>m.value?.op==='project');
  if(!projects.length) return;
  const at=`/memos/${plan.memos.indexOf(projects[0])}/value/op`;
  const check=(test,why)=>need(test,`${refusal}: ${why} at ${at}`);
  check(projects.length===1,'more than one keyed projection');
  const memos=new Map(plan.memos.map(m=>[m.name,m.value]));
  const seen=new Set();
  let each=loop?.each;
  while(each?.op==='read' && memos.has(each.source) && !seen.has(each.source)) {
    seen.add(each.source);
    each=memos.get(each.source);
  }
  check(each===projects[0].value,'it must directly feed the live For');
  need(!options.window,'ordinary For map is unsupported with the window target');
  function shows(nodes) {
    return (nodes??[]).some(v=>v.kind==='show' || shows(v.children) || shows(v.fallback));
  }
  check(!shows(loop.children),'row Show over projected records');
}

// The frontend's map equation is checked again: plan JSON is also an input,
// and the source key (from the sheet) and view key must be the same field.
export function projectedMap(project,{key,deref,need}) {
  const check=(test,why)=>need(test,`${refusal}: ${why}`);
  need(key,'ordinary For requires a presentation list.key (the identity plan has no business key field)');
  const map=project.value;
  check(map?.op==='map','expected a map of the store list');
  check(!['filter','map','project'].includes(deref(map.array)?.op),
    'it must map the store list directly, not another view');
  check(map.body?.op==='object','expected an explicit flat record');
  const names=map.body.fields.map(f=>f.key);
  check(new Set(names).size===names.length,'duplicate record field');
  check(project.key===key,`projection key ${project.key} is not the business key ${key}`);
  const copied=map.body.fields.find(f=>f.key===key);
  check(copied,`map drops key ${key}`);
  check(same(copied.value,{op:'get',object:local(map.param),key}),`map changes key ${key}`);
  return map;
}

export function checkProjection(map,fields,need) {
  const check=(test,why)=>need(test,`${refusal}: ${why}`);
  const {expr}=expressions(check);
  const scope={locals:new Map([[map.param,scalar(fields,'source')]]),
    read(name) { check(false,`map reads ${name} outside its source record`); }};
  for(const {key,value} of map.body.fields) check(Object.hasOwn(native,expr(value,scope).type),
    `field ${key} is not a scalar`);
}
