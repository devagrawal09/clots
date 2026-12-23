import {visit} from './markup.mjs';

// What the search box shows while its signal is held by a pending action.
//
// Typing changes the box before RX runs. If the write is held, the displayed
// signal keeps its old value, and RX leaves the box alone until the effect
// that sets it runs again. That is when the hold ends, even if it ends on the
// old value. RX also compiles every dynamic attribute of the section template
// into ONE effect, so a changed section class or button state puts the
// displayed value back too.
//
// `typed` is that text. It exists only between a held edit and the next run
// of the effect. The idle path pays an Option test, and one string compare
// that decides whether RX itself changed the box.
export function heldField(plan,ir,ctx) {
  const input=ir.rootPorts.find(p=>p.input);
  const none={state:'',copy:'',fns:'',route:'',settle:'',open:()=>'',close:()=>'',fresh:''};
  if(!input) return none;
  const field=ir.rootPorts.find(p=>p.port==='Field' && p.node===input.node);
  const states=ir.rootPorts.filter(p=>p.port==='Disabled' && !p.branch);
  const signals=new Set(plan.sources.filter(s=>s.kind==='signal').map(s=>s.name));
  const reads=e=>{const names=new Set();visit(e,v=>{if(v.op==='read') names.add(v.source);});return [...names];};
  const inputs=reads([ir.theme,states.map(p=>p.value)].filter(Boolean)).filter(name=>signals.has(name) && name!==input.input);
  const cells=inputs.map(name=>`s.graph.nodes[${ctx.slot(name)}].value`);
  // A state read through a memo reruns the effect when that result changes.
  const derived=states.filter(p=>reads(p.value).some(name=>!signals.has(name))).map(p=>`s.page.head.${p.field} != next.head.${p.field}`);
  const changed=[`held_slot(s.graph, ${ctx.slot(input.input)}) is .None`,...cells.map((cell,i)=>`${cell} != s.out.typed_from[${i}]`),...derived].join(' || ');
  return {
    state:'\n    typed: Option<str> = .None, typed_from: Vec<Value> = []',
    copy:', typed: s.out.typed.clone()',
    fns:`// Keep the edit beside the displayed value of what else its effect reads.
priv fn type_box(mut s: State, event: clots.Routed, bytes: Vec<u8>) {
    s.out.typed = .None
    s.out.typed_from.clear()
    if s.graph.actions.flights.is_empty() && s.graph.actions.held.is_empty() { return }
    s.out.typed = .Some(std.text.from_utf8_lossy(bytes[event.value.at..(event.value.at + event.value.len)]))
    s.out.typed_from = [${cells.map(cell=>cell+'.clone()').join(', ')}]
}
// Publish the box, not the signal. A second call puts the signal back.
priv fn swap_box(mut s: State) {
    if s.out.typed is .Some(_) {
        let text = std.mem.take(mut s.out.typed) ?? ""
        s.out.typed = .Some(std.mem.replace(mut s.page.head.${field.field}, move text))
    }
}
// The editor ignores a new value under a revision it has already seen.
// Count a change it did not make itself as an edit of our own.
priv fn number_box(mut s: State) {
    if s.out.field_sent == s.out.field_rev && s.page.head.${field.field} != s.out.header.${field.field} { s.out.field_rev += 1 }
}
`,
    route:'\n    if event.kind is .Field { type_box(mut s, event, bytes) }',
    settle:`    if s.out.typed is .Some(_) && (${changed}) { s.out.typed = .None }\n`,
    open:s=>`    swap_box(mut ${s})\n    if !first { number_box(mut ${s}) }\n`,
    close:s=>`\n    swap_box(mut ${s})`,
    fresh:`    if s.out.typed is .Some(text) { page.head.${field.field} = text.clone() }\n`,
  };
}
