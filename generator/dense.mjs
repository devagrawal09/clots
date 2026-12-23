// A typed external replacement has one record layout and no nested refs.
// Share field offsets, retaining the ordinary heap ABI for dynamic overlays.
export function dense(code,keys,need) {
  if(!keys) return code;
  const n=keys.length;
  for(const [before,after] of [
    ['priv struct Collection {','priv struct Collection {\n    start: u64 = 0,'],
    ['    for i in 0..g.heap.data[n].keys.len() {',`    let first = g.heap.data[n].start
    if first != 0 {
        ${keys.map((key,i)=>`if key == ${key} { return first + ${i} }`).join('\n        ')}
        assert false
    }
    for i in 0..g.heap.data[n].keys.len() {`],
    ['        let used = false\n        for id in g.heap.data[i].cells {',`        let used = false
        let first = g.heap.data[i].start
        if first != 0 {
            for w in g.actions.held { if w.cell >= first && w.cell < first + ${n} { used = true } }
        }
        for id in g.heap.data[i].cells {`],
    ['        let cells = std.mem.take(mut g.heap.data[i].cells)',`        let first = g.heap.data[i].start
        if first != 0 { for id in first..(first + ${n}) { dispose(mut g, id) } }
        let cells = std.mem.take(mut g.heap.data[i].cells)`],
  ]) {
    need(code.includes(before),`missing dense store hook ${before}`);
    code=code.replace(before,after);
  }
  return code;
}
