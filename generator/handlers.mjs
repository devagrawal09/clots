import {same,visit} from './markup.mjs';
import {removeAction} from './validate.mjs';

// validate has proved the store/filter path and admission has proved
// unique immutable keys. Order preservation alone is NOT a single exit.
// Also rule out escaping the base list into a scalar: then its identity
// could be observed after an in-place edit.
function singleExit(plan,ir,action,step) {
  if(action!==removeAction(plan) || action.params.length!==1 || plan.memos.length!==2) return false;
  const [drop,...rest]=action.steps;
  const filter=drop.value, arg=action.params[0];
  const key=name=>({op:'get',object:{op:'local',name},key:'id'});
  const id={op:'local',name:arg};
  const store=plan.sources.find(s=>s.kind==='store');
  if(drop.source!==store.name || filter.param===arg || !same(step.args,[key(ir.loop.item)]) ||
     !(same(filter.body,{op:'ne',left:key(filter.param),right:id}) ||
       same(filter.body,{op:'ne',left:id,right:key(filter.param)}))) return false;
  const signals=new Set(plan.sources.filter(s=>s.kind==='signal').map(s=>s.name));
  if(!rest.every(w=>w.op==='write' && !w.path && signals.has(w.source))) return false;
  let safe=true;
  visit([plan.markup,plan.actions,plan.sources],e=>{
    const value=e.op==='write' && signals.has(e.source)?e.value:e.kind==='signal'?e.seed:null;
    if(value) visit(value,v=>{if(v.op==='read' && !signals.has(v.source)) safe=false;});
  });
  return safe;
}
export function handlers(plan,ir,ctx,need,abi) {
  const {block,expr,write}=ctx;
  const arms=[],fns=[];
  function click(p,isRow) {
    const guard=['if !(event.kind is .Activate) { return false }'];
    const disabled=(isRow?ir.rowPorts:ir.rootPorts).find(d=>d.node===p.node && d.port==='Disabled');
    if(disabled) guard.push(`if ${isRow?'s.page.rows[row_index(s.page.rows, key.to_i64())]':'s.page.head'}.${disabled.field} { return false }`);
    const body=[];
    let fast;
    for(const step of p.steps) {
      if(step.op==='write') { write(step,body); continue; }
      need(step.op==='call','unsupported event step '+step.op);
      const action=plan.actions.find(a=>a.name===step.action);
      need(action && step.args.length===action.params.length,'unsupported action '+step.action);
      if(ir.hosted && action.steps[0]?.op==='try') {
        const keyed=isRow && same(step.args,[{op:'get',object:{op:'local',name:ir.loop.item},key:'id'}]);
        need(p.steps.length===1 && (keyed || !step.args.length),`unsupported host action arguments for ${action.name}`);
        const effect=keyed?'Front':isRow?'Status':'Append';
        const code=abi.site(step,effect);
        const arg=keyed?'"${request_key(s, key.to_i64())}", key.to_i64()':'""';
        return block([...guard,'if has_request(s) { return false }','begin_update(mut s)',`request(mut s, ${code}, .${effect}, ${arg})`]);
      }
      const args=step.args.map(v=>expr(v,body,'0'));
      if(action===abi.claim) {
        need(isRow && same(step.args[0],{op:'get',object:{op:'local',name:ir.loop.item},key:'id'}),'claim must pass the current row id');
        body.push(`claim(mut g, ${args[0]})`);
      } else if(!ir.hosted && action===plan.actions[1]) {
        const [add,...after]=action.steps;
        const value=expr(add.value,body,'0');
        body.push('let base = g.actions.lanes[0].base','let list = ref_id(g.nodes[base].value)',
          `let entry = cell(mut g, move ${value})`, 'g.heap.data[list].cells.push(entry)',
          'let len = g.heap.data[list].cells.len()',
          'g.actions.writes.push(Write { cell: g.heap.data[list].length, value: .Num(len.to_i64()) })');
        for(const w of after) write(w,body);
        guard.push('if !s.graph.actions.flights.is_empty() { return false }','s.index.source = .None');
      } else {
        const locals=new Map(action.params.map((name,i)=>[name,args[i]]));
        if(isRow && p.steps.length===1 && singleExit(plan,ir,action,step)) {
          fast=body.slice();
          for(const w of action.steps.slice(1)) write(w,fast,locals);
        }
        for(const w of action.steps) write(w,body,locals);
      }
    }
    fns.push(`priv fn handle_${p.site}(mut g: Graph, item: Value) ${block(body)}`);
    const op=[...guard,'begin_update(mut s)'];
    if(isRow) op.push('let k = lower_bound(s.index.items, key.to_i64())','let item = Value.Ref(s.index.items[k].record)');
    if(p.steps.some(w=>w.op==='write' && w.source===ir.host?.bindings.filter)) op.push('s.out.offset = 0.0');
    const call=`handle_${p.site}(mut s.graph, ${isRow?'item':'.Empty'})`;
    if(fast) {
      fns.push(`priv fn after_exit_${p.site}(mut g: Graph, item: Value) ${block(fast)}`);
      op.push(`if can_remove(s) {
        after_exit_${p.site}(mut s.graph, item)
        remove_key(mut s, k)
    } else { ${call} }`);
    } else op.push(call);
    return block(op);
  }
  for (const row of [false,true]) for(const p of row?ir.rowPorts:ir.rootPorts) {
    if(p.port!=='Bind' || p.reserved) continue;
    let arm;
    if(p.input) arm=`{
            if !(event.kind is .Field) || event.field_revision <= s.out.field_rev { return false }
            ${p.effect?'if has_request(s) { return false }':''}
            let span = event.value
            if span.at > bytes.len() || span.len > bytes.len() - span.at { return false }
            let .Some(value) = (try std.bytes.to_str(bytes[span.at..(span.at + span.len)])).ok() else { return false }
            begin_update(mut s)
            ${p.effect?`request(mut s, ${abi.site(p.effect,'Membership')}, .Membership, value.clone())`:''}
            s.graph.actions.writes.push(Write { cell: ${ctx.slot(p.input)}, value: .Text(move value) })
            s.out.field_rev = event.field_revision
            s.out.offset = 0.0
        }`;
    else if(row) ctx.inRow(ir.loop.item,()=>{arm=click(p,true);});
    else arm=click(p,false);
    arms.push(`${p.site} => ${arm}`);
  }
  return {arms:arms.join('\n        '),fns:fns.join('\n')};
}
