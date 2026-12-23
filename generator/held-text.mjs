import {visit} from './markup.mjs';

function once(source,from,to) {
  if(source.split(from).length!==2) throw Error(`expected one match: ${from}`);
  return source.replace(from,()=>to);
}

// Header text that reads the displayed list on only some of its branches,
// for example `status != "" ? status : visible.length == 0 ? "None" : ""`.
//
// While a guess is shown, RX runs such an effect against the screen. A held
// write to the list itself voids the guess, and the effect goes back to the
// held action, where it reads that action's pending signals. If the branch
// they pick skips the list, the run cannot follow the next guess onto the
// screen, so the old text stays, even beside new rows. The next run that
// does read a displayed guess moves the effect back.
//
// The guess can also be voided after such a run. That drops the effect's link
// to the list, and then only a write to a signal it reads can run it again.
//
// `held` marks an effect on the action's side, `follows` whether its last run
// beside the guess read the list, and `cut` a dropped link. Text whose every branch reads the
// list, or none does, always follows the screen and gets no code here.
const lit=value=>({op:'literal',value});
const no=lit(false),yes=lit(true);
const constant=e=>e.op==='literal';
const either=(a,b)=>a===yes || b===yes?yes:a===no?b:b===no?a:{op:'or',left:a,right:b};
const choose=(test,a,b)=>a===b?a:{op:'cond',test,then:a,else:b};

export function heldText(plan,ir,ctx) {
  const none={state:'',fns:'',runtime:code=>code,refresh:code=>code,fresh:code=>code};
  const memos=new Map(plan.memos.map(m=>[m.name,m.value]));
  const sources=new Map(plan.sources.map(s=>[s.name,s.kind]));
  // The hidden slots project the visible memo's length and nonempty test.
  for(const name of ['__visibleCount','__nonempty']) memos.set(name,{op:'read',source:plan.memos[0].name});
  const facts=new Map();
  function follow(tree,seen) {
    if(!tree || typeof tree!=='object') return;
    if(tree.op==='read') { const f=of(tree.source); seen.list||=f.list; for(const s of f.signals) seen.signals.add(s); }
    for(const child of Object.values(tree)) follow(child,seen);
  }
  function of(name) {
    if(facts.has(name)) return facts.get(name);
    const seen={list:sources.get(name)==='optimistic',signals:new Set(sources.get(name)==='signal'?[name]:[])};
    facts.set(name,seen);
    if(memos.has(name)) follow(memos.get(name),seen);
    return seen;
  }
  // A test may go through a memo. Pending signals must show in it too, and
  // the memo's own slot only has the displayed answer.
  function inline(e) {
    if(!e || typeof e!=='object') return e;
    if(Array.isArray(e)) return e.map(inline);
    if(e.op==='read' && memos.has(e.source) && !of(e.source).list) return inline(memos.get(e.source));
    return Object.fromEntries(Object.entries(e).map(([k,v])=>[k,inline(v)]));
  }
  // Does evaluating e reach the displayed list? Its tests use the same
  // short circuits as e, so no branch is read that RX would not read.
  const listed=e=>e.op==='read'?(of(e.source).list?yes:no):undefined;
  function reaches(e,hit=listed) {
    if(!e || typeof e!=='object') return no;
    const go=child=>reaches(child,hit), found=hit(e);
    if(found) return found;
    if(e.op==='cond') return either(go(e.test),choose(e.test,go(e.then),go(e.else)));
    if(e.op==='and') return either(go(e.left),choose(e.left,go(e.right),no));
    if(e.op==='or') return either(go(e.left),choose(e.left,no,go(e.right)));
    return Object.values(e).reduce((all,child)=>either(all,go(child)),no);
  }
  const texts=ir.rootPorts.filter(p=>p.port==='Text' && !p.branch).map(p=>{
    const all={list:false,signals:new Set()};
    follow(p.values,all);
    const own=new Set();
    visit(p.values,e=>{if(e.op==='read' && !of(e.source).list) for(const name of of(e.source).signals) own.add(name);});
    return {field:p.field,reach:reaches(p.values),cells:[...all.signals].map(ctx.slot),own:[...own].map(ctx.slot)};
  }).filter(t=>!constant(t.reach));
  if(!texts.length) return none;
  // The list memo reruns only for a row field its test read on that row.
  // Under "all", for example, `mode == "all" || owner == ""` skips the owner.
  const {param,body}=plan.memos[0].value, keys=new Set();
  visit(body,e=>{if(e.op==='get' && e.object.op==='local' && e.object.name===param) keys.add(e.key);});
  const fields=[...keys].map(key=>{
    const lines=[], test=reaches(body,e=>e.op==='get' && e.object.op==='local' && e.object.name===param?(e.key===key?yes:no):undefined);
    const result=ctx.expr(inline(test),lines,'0',new Map([[param,'item']]));
    return {id:ctx.intern(key),code:ctx.block([...lines,`truth(${result})`])};
  });
  const value=id=>`s.graph.nodes[${id}].value`;
  const parts=texts.map(({field,reach,cells,own})=>{
    const lines=[], result=ctx.expr(inline(reach),lines,'0');
    // Match only declarations emitted by expr, never a substring of RX text.
    const pending=code=>code.replace(/^(\s*let v\d+ = )read\(mut g, (\d+), 0\)$/gm,'$1draft(g, $2, tx)');
    return `priv fn reaches_${field}(mut g: Graph, tx: u64) -> bool ${pending(ctx.block([...lines,`truth(${result})`]))}
priv fn hold_${field}(mut s: State, mut head: Head, joined: u64, list: bool) {
    let lane = s.graph.actions.lanes[0]
    // Landing publishes every pending value and reruns the effect.
    if lane.tx == 0 {
        s.out.parked_${field} = .None
        s.out.held_${field} = false; s.out.follows_${field} = true; s.out.cut_${field} = false; s.out.void_${field} = false
        s.out.from_${field}.clear(); s.out.own_${field}.clear()
        return
    }
    let voided = s.graph.actions.held_lanes.contains(lane.shown)
    // Owner 0 drafts any pending value, whichever action holds it.
    let wrote = !s.out.own_${field}.is_empty() && (${own.map((id,i)=>`s.out.own_${field}[${i}] != draft(s.graph, ${id}, 0)`).join(' || ')})
    let ran = wrote || list${cells.map((id,i)=>` || (!s.out.from_${field}.is_empty() && s.out.from_${field}[${i}] != ${value(id)})`).join('')}
    // A run reads pending signals if one of them changed, or if the list was
    // on the action's side when the event began. Any other run reads the
    // screen, even inside the action: a second guess, for example.
    let screen = 18446744073709551615u64 // owns no pending write
    let inside = joined != 0 && (wrote || voided || s.out.void_${field})
    let tx = if inside { joined } else { screen }
    s.out.void_${field} = voided
    if voided && !s.out.held_${field} {
        s.out.held_${field} = true
        s.out.cut_${field} = !s.out.follows_${field}
    }
    if !s.out.held_${field} {
        if ran { s.out.follows_${field} = reaches_${field}(mut s.graph, if wrote { tx } else { screen }) }
    } else {
        if s.out.cut_${field} { ran = wrote } else if inside { ran = true }
        let read_list = ran && reaches_${field}(mut s.graph, tx)
        if read_list { s.out.cut_${field} = false }
        if read_list && !voided { s.out.held_${field} = false; s.out.follows_${field} = true }
        else if inside || !ran { head.${field} = s.page.head.${field}.clone() }
    }
    s.out.parked_${field} = if s.out.held_${field} { .Some(head.${field}.clone()) } else { .None }
    s.out.from_${field} = [${cells.map(id=>value(id)+'.clone()').join(', ')}]
    s.out.own_${field} = [${own.map(id=>`draft(s.graph, ${id}, 0)`).join(', ')}]
}`;
  });
  const each=line=>texts.map(({field})=>line(field)).join('\n');
  return {
    state:texts.map(({field})=>`\n    held_${field}: bool = false, follows_${field}: bool = true, cut_${field}: bool = false, void_${field}: bool = false, from_${field}: Vec<Value> = [], own_${field}: Vec<Value> = [], parked_${field}: Option<str> = .None`).join(''),
    fns:`${parts.join('\n')}
${fields.map(({id,code})=>`priv fn filter_reads_${id}(mut g: Graph, item: Value) -> bool ${code}\n`).join('')}// Did the displayed list, or a row field its filter read, get a write?
priv fn filter_edited(mut s: State, list: u64) -> bool {
    let cells = std.mem.take(mut s.graph.actions.filter_cells)
    if s.graph.actions.lanes[0].tx == 0 { return false }
    if s.index.source != .Some(list) { return true }
    for cell in cells {
        let i = row_offset(s, s.graph.nodes[cell].record_key)
        if i == s.index.items.len() { continue }
        let item = Value.Ref(s.index.items[i].record)
        // A guess replaces the row. An edit under it is not on the screen.
${fields.map(({id})=>`        if field(s.graph, item, ${id}) == cell { if filter_reads_${id}(mut s.graph, item) { return true } }`).join('\n')}
    }
    false
}
`,
    // Refresh runs after the dispatch has closed. Keep the action it joined.
    runtime(code) {
      code=once(code,'serial: u64 = 0,','serial: u64 = 0, joined: u64 = 0, filter_cells: Vec<u64> = [],');
      code=once(code,'        changed_cell(mut g, id, next)\n','        note_cell(mut g, id)\n        changed_cell(mut g, id, next)\n');
      // The first held write splits a field's shown and pending values, and
      // the list reruns on the screen too. Later ones stay with the action.
      code=once(code,'        let cell = w.cell\n        if held_slot(','        let cell = w.cell\n        if held_slot(g, cell) is .None { note_cell(mut g, cell) }\n        if held_slot(');
      code=once(code,'priv fn submit(mut g: Graph) {',`// Row fields the filter may read, written beside a guess during this event.
priv fn note_cell(mut g: Graph, id: u64) {
    if !g.actions.lanes.is_empty() && g.actions.lanes[0].tx != 0 && g.nodes[id].record_key != 0 && (g.nodes[id].row_mask & 1) != 0 { g.actions.filter_cells.push(id) }
}
priv fn submit(mut g: Graph) {`);
      code=once(code,'    g.actions.dispatch = 0\n    follow_bases(mut g, 0)',
        '    if g.actions.dispatch != 0 { g.actions.joined = g.actions.dispatch }\n    g.actions.dispatch = 0\n    follow_bases(mut g, 0)');
      return once(code,'    g.actions.dispatch = tx\n','    g.actions.dispatch = tx\n    g.actions.joined = tx\n');
    },
    refresh(code) {
      code=once(code,'    let list = ref_id(input_list(mut s.graph))\n    let full = true\n',
        '    let list = ref_id(input_list(mut s.graph))\n    let filter_ran = filter_edited(mut s, list)\n    let full = true\n');
      return code.replace(/^    let next = project_header\(mut s\.graph, len[^\n]*\n/m,line=>line+
        '    let joined = s.graph.actions.joined\n    s.graph.actions.joined = 0\n'+
        each(field=>`    hold_${field}(mut s, mut next.head, joined, filter_ran)`)+'\n');
    },
    // Replay the parked effect, never the retained page or its tape.
    fresh:code=>once(code,'    let page = project_header(mut s.graph, values.len(), count)\n',
      '    let page = project_header(mut s.graph, values.len(), count)\n'+
      each(field=>`    if s.out.parked_${field} is .Some(saved) { page.head.${field} = saved.clone() }`)+'\n'),
  };
}
