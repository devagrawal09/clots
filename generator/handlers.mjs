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
  const stops=new Map();
  let taken='';
  function click(p,isRow) {
    const guard=['if !(event.kind is .Activate) { return false }'];
    const disabled=(isRow?ir.rowPorts:ir.rootPorts).find(d=>d.node===p.node && d.port==='Disabled');
    if(disabled) guard.push(`if ${isRow?'s.page.rows[row_index(s.page.rows, key.to_i64())]':'s.page.head'}.${disabled.field} { return false }`);
    const body=[];
    let fast, parked;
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
          `let raw = ${ir.keySpec.string?'text':'number'}(g.nodes[field(g, ${value}, ${ctx.intern('id')})].value)`,
          'let _ = remember(mut g.keys, raw)',
          `let entry = cell(mut g, move ${value})`, 'g.heap.data[list].cells.push(entry)',
          'let len = g.heap.data[list].cells.len()',
          'g.actions.writes.push(Write { cell: g.heap.data[list].length, value: .Num(len.to_i64()) })');
        for(const w of after) write(w,body);
        // RX resolves the insertion index and the record before entering
        // the setter. A held delete can leave a hole, and a held append
        // makes this an overwrite at the published numeric index.
        parked=body.slice(0,body.indexOf('let base = g.actions.lanes[0].base'));
        // The held order has its own dense store. New writes one slot,
        // not the list-valued base. Replacing the base here incorrectly
        // re-subscribes a later optimistic guess to held filter inputs.
        parked.push('join_slot(mut g, host_base(g))','let list = ref_id(setter_list(g))',
          'let store = ref_id(committed_list(g))',
          'let index = number(g.nodes[g.heap.data[store].length].value).to_u64()',
          `if index < g.heap.data[list].cells.len() {
            g.actions.writes.push(Write { cell: g.heap.data[list].cells[index], value: move ${value} })
        } else {
            let entry = cell(mut g, move ${value})
            g.heap.data[list].cells.push(entry)
            g.actions.writes.push(Write { cell: g.heap.data[list].length, value: .Num((index + 1).to_i64()) })
        }`);
        for(const w of after) write(w,parked);
        // Every signal the append writes; a parked one makes it join.
        need(after.every(w=>w.op==='write' && !w.path),'append may only write signals after its row');
        const signals=[...new Set(after.map(w=>ctx.slot(w.source)))];
        stops.set(p.site,ir.keySpec.string?'.Some("clots: New issue with a pending string key is unsupported")':
          `parked_append_stop(s.graph, number(s.graph.nodes[${ctx.slot(ir.host.bindings.allocator)}].value), [${signals.join(', ')}])`);
        // A host can add rows too, so the next id may be taken without any
        // pending save. One row per key is a limit of the generator.
        if(!ir.keySpec.string) taken=`site == ${p.site} {
            let token = occurrence(s.graph.keys, number(s.graph.nodes[${ctx.slot(ir.host.bindings.allocator)}].value))
            if token != 0 && row_offset(s, token) < source_length(s) { return .Some("clots: New issue would add a key that is already in the list") }
        }`;
        guard.push('if stop_reason(s, b.site) is .Some(_) { return false }');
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
    if(parked) {
      fns.push(`priv fn append_parked_${p.site}(mut g: Graph, item: Value) ${block(parked)}`);
      op.push(`if s.graph.actions.flights.is_empty() {
        s.index.source = .None
        ${call}
    } else if held_slot(s.graph, host_base(s.graph)) is .None {
        // The canonical length is free to publish. The optimistic overlay
        // keeps its own length until the flight settles.
        ${call}
    } else { append_parked_${p.site}(mut s.graph, ${isRow?'item':'.Empty'}) }`);
    } else if(fast) {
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
    if(p.input && p.effect) stops.set(p.site,`if held_slot(s.graph, host_base(s.graph)) is .Some(_) {
            .Some("clots: hosted search requires a settled list order")
        } else { .None }`);
    if(p.input) arm=`{
            if !(event.kind is .Field) || event.field_revision <= s.out.field_rev { return false }
            ${p.effect?'if has_request(s) || (!s.graph.actions.flights.is_empty() && stop_reason(s, b.site) is .Some(_)) { return false }':''}
            let span = event.value
            if span.at > bytes.len() || span.len > bytes.len() - span.at { return false }
            let .Some(value) = (try std.bytes.to_str(bytes[span.at..(span.at + span.len)])).ok() else { return false }
            begin_update(mut s)
            ${p.effect?`request(mut s, ${abi.site(p.effect,'Membership')}, .Membership, value.clone())`:''}
            ${p.effect?`// The synchronous search also writes its continuation signal.
            // A prior rejection can hold that slot without holding the list.
            if !s.graph.actions.flights.is_empty() { join_slot(mut s.graph, ${ctx.slot(abi.actions.get(p.effect.action).success.source)}) }`:''}
            s.graph.actions.writes.push(Write { cell: ${ctx.slot(p.input)}, value: .Text(move value) })
            s.out.field_rev = event.field_revision
            s.out.offset = 0.0
        }`;
    else if(row) ctx.inRow(ir.loop.item,()=>{arm=click(p,true);});
    else arm=click(p,false);
    arms.push(`${p.site} => ${arm}`);
  }
  if(stops.size) fns.push(`pub fn stop_reason(s: State, site: u32) -> Option<str> {
    if s.graph.actions.flights.is_empty() {
        ${taken?'if '+taken:''}
        return .None
    }
    match site {
        ${[...stops].map(([site,reason])=>`${site} => ${reason}`).join(',\n        ')},
        _ => .None
    }
}
pub fn App.stop_reason(app: App, site: u32) -> Option<str> { clots_app.stop_reason(app.graph, site) }`);
  return {arms:arms.join('\n        '),fns:fns.join('\n')};
}
