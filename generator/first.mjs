import {applyHooks} from './apply-hooks.mjs';

// Specialize a pure expression over a validated flat external layout. There
// are no staged writes at mount. Read tagged values in place, rather than
// cloning source strings into temporary Values and comparing the clones.
// Fall back to the ordinary projector for any unsupported expression or for
// literal/dynamic records with a different physical layout.
function routines(ir,keyed,items,ctx,graph) {
  const fields=items[0]?.fields??[];
  const {slot,str}=ctx;
  function value(e,param) {
    if(e.op==='read') return {code:`${graph}.nodes[${slot(e.source)}].value`, signal:true};
    if(e.op==='get' && e.object.op==='local' && e.object.name===param) {
      const offset=fields.findIndex(f=>f.key===e.key);
      if(offset!==-1) return {code:`${graph}.nodes[first + ${offset}].value`, row:true};
    }
    if(e.op==='literal') {
      if(typeof e.value==='string') return {code:`Value.Text(${str(e.value)})`};
      if(typeof e.value==='boolean') return {code:`Value.Flag(${e.value})`};
      if(Number.isSafeInteger(e.value) && e.value>=0) return {code:`Value.Num(${e.value})`};
    }
  }
  function test(e,param,hoisted,cached) {
    if(cached?.(e)) return {code:'item.counted',row:true};
    if(hoisted) {
      const expression=test(e,param);
      if(expression?.signal && !expression.row) {
        let name=hoisted.get(expression.code);
        if(!name) { name=`invariant_${hoisted.size}`; hoisted.set(expression.code,name); }
        return {code:name};
      }
    }
    const v=value(e,param);
    if(v) return {...v,code:`truth(${v.code})`};
    if(e.op==='and'||e.op==='or') {
      const a=test(e.left,param,hoisted,cached),b=test(e.right,param,hoisted,cached);
      if(a&&b) return binary(a,e.op==='and'?'&&':'||',b);
    }
    if(e.op==='eq'||e.op==='ne') {
      const a=value(e.left,param),b=value(e.right,param);
      if(a&&b) return binary(a,e.op==='eq'?'==':'!=',b);
    }
  }
  const binary=(a,op,b)=>({code:`(${a.code} ${op} ${b.code})`,row:a.row||b.row,signal:a.signal||b.signal});
  function label(e,param) {
    const v=value(e,param);
    if(v) return `text(${v.code})`;
    if(e.op==='or'||e.op==='and') {
      const t=test(e.left,param),a=label(e.left,param),b=label(e.right,param);
      if(t&&a&&b) return `if ${t.code} { ${e.op==='or'?a:b} } else { ${e.op==='or'?b:a} }`;
    }
  }
  const [visible,counted]=keyed.filters.map(f=>test(f.body,f.param)?.code);
  // Refilter is reached only when no count dependency or row was touched.
  // An identical count subpredicate can read its existing membership bit.
  const normalized=(e,param)=>JSON.stringify(e,(_,v)=>v?.op==='local' && v.name===param ? {...v,name:'$row'} : v);
  const countTree=normalized(keyed.filters[1].body,keyed.filters[1].param);
  const hoisted=new Map();
  const [filter]=keyed.filters;
  const refilter=test(filter.body,filter.param,hoisted,e=>normalized(e,filter.param)===countTree)?.code;
  const invariants=[...hoisted].map(([expression,name])=>`    let ${name} = ${expression}\n`).join('');
  const props=[];
  for(const p of ir.rowPorts) {
    if(p.port==='Bind') continue;
    const expression=p.port==='Text'?(p.values.length===1 && label(p.values[0],ir.loop.item)):
      (['Style','Disabled'].includes(p.port) && test(p.value,ir.loop.item)?.code);
    if(!expression) return {visible,counted,refilter,invariants};
    props.push(`${p.field}: ${expression}`);
  }
  return {visible,counted,props,refilter,invariants};
}

export function firstPage(template,ir,keyed,items,ctx) {
  const {visible,counted,props,refilter,invariants}=routines(ir,keyed,items,ctx,'s.graph');
  if(!visible||!counted||!props) return template;
  return applyHooks(template,[
    ['        let item = Match { key, record }',`        let first = s.graph.heap.data[record].start
        if first != 0 {
            let visible = ${visible}
            let counted = ${counted}
            if counted { s.index.count += 1 }
            s.index.items.push(Match { key, record, visible, counted, dirty: s.serial })
            if visible { rows.push(Row { key, ${props.join(', ')} }) }
            continue
        }
        let item = Match { key, record }`],
    ['    s.projected = rows.len()',`    s.tested = n
    s.counted = n
    s.projected = rows.len()`],
    ['priv fn refilter(mut s: State) {',`priv fn refilter(mut s: State) {${invariants ? '\n'+invariants.trimEnd() : ''}`],
    ['        let visible = test_0(mut s.graph, .Ref(record))',`        let first = s.graph.heap.data[record].start
        let visible = if first != 0 { ${refilter} } else { test_0(mut s.graph, .Ref(record)) }`],
    ['                rows.push(project_item(mut s.graph, .Ref(record)))',`                if first != 0 { rows.push(Row { key, ${props.join(', ')} }) }
                else { rows.push(project_item(mut s.graph, .Ref(record))) }`],
  ],(ok,message)=>{if(!ok) throw Error(message);});
}

// These projectors run only after transaction settlement, so a pure read
// from a validated flat row may borrow values just like the mount path.
// Keep the emitted evaluator for unsupported expressions and dynamic rows.
export function denseProjectors(code,ir,keyed,items,ctx,need) {
  const {visible,counted,props}=routines(ir,keyed,items,ctx,'g');
  const edits=[];
  for(const [name,type,expression] of [
    ['test_0','bool',visible],
    ['test_1','bool',counted],
    ['project_item','Row',props && `Row { key: record_key(g, record), ${props.join(', ')} }`],
  ]) {
    if(!expression) continue;
    const fn=`priv fn ${name}(mut g: Graph, item: Value) -> ${type} {`;
    edits.push([fn,`${fn}
    let record = ref_id(item)
    let first = g.heap.data[record].start
    if first != 0 { return ${expression} }`]);
  }
  return applyHooks(code,edits,need);
}

export function deltas(code,need) {
  const hook='    if full { rebuild_index(mut s, list) }';
  return applyHooks(code,[[hook,`    let length = number(s.graph.nodes[s.graph.heap.data[list].length].value).to_u64()
    if full || (length != s.index.items.len() && (merge || !s.graph.touched.is_empty())) {
        rebuild_index(mut s, list)
        merge = true
    } else if length > s.index.items.len() {
        extend_index(mut s, list, length)
    } else if s.graph.all_visible && !s.graph.all_count && !s.graph.all_row &&
              s.graph.touched.is_empty() && s.options.block_size == 0 {
        refilter(mut s)
        merge = false
    }`]],need);
}

// This lowering is separate from the full renderer, including in a window
// build used by a full-mode host. Only publication opts the model in.
export function windowFilter(template,ir,keyed,items,ctx) {
  const {refilter,invariants}=routines(ir,keyed,items,ctx,'s.graph');
  const fallback='test_0(mut s.graph, .Ref(record))';
  const estimate=ir.host.window?.estimate;
  let logical='s.projected += 1\n    project_item(mut s.graph, .Ref(item.record))';
  if(estimate?.kind==='constant') logical='Row { key, deferred: true }';
  else if(estimate) {
    const port=ir.rowPorts.find(p=>p.port==='Text' && ir.row[p.node-1].rule===estimate.element);
    const e=port?.values.length===1 && port.values[0];
    if(e?.op==='get' && e.object.op==='local' && e.object.name===ir.loop.item) {
      const offset=items[0].fields.findIndex(f=>f.key===e.key && typeof f.value.value==='string');
      if(offset>=0) logical=`if first != 0 && s.graph.nodes[first + ${offset}].value is .Text(value) && value.len <= 4294967295u64 {
        return Row { key, deferred: true, estimated_bytes: value.len.to_u32() }
    }
    ${logical}`;
    }
  }
  const values={INVARIANTS:invariants??'',LOGICAL:logical,
    PREDICATE:refilter?`if first != 0 { ${refilter} } else { ${fallback} }`:fallback};
  return template.replace(/@(\w+)@/g,(_,key)=>values[key]);
}
