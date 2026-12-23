// Change ascending-id comparisons to the host's sparse rank labels. Every replacement must
// match, so a change in the runtime source cannot be adapted by half.
export function ordered(code,need) {
  for(const [before,after] of [
    ['priv struct Graph {','priv struct Graph {\n    ranks: Map<i64, i64> = Map.new<i64, i64>()'],
    ['enum Change { Reset,','enum Change { Front, Swap(u64, u64), Reset,'],
    ['.Reset => { assert first }','.Reset => { assert first }\n            .Swap(a, b) => emit_swap(s, mut t, a, b)\n            .Front => t.moveBefore(hole(s.out.viewport, RANGE), live_at(s, 0), live_at(s, 1))'],
    ['fn lower_bound(items:', 'fn lower_bound(g: Graph, items:'],
    ['fn row_index(rows:', 'fn row_index(g: Graph, rows:'],
    ['lower_bound(s.index.items,', 'lower_bound(s.graph, s.index.items,'],
    ['row_index(s.page.rows,','row_index(s.graph, s.page.rows,'],
    ['if k < key { lo', 'if order_rank(g, k) < order_rank(g, key) { lo'],
    ['items[mid].key < key', 'order_rank(g, items[mid].key) < order_rank(g, key)'],
    ['rows[mid].key < key', 'order_rank(g, rows[mid].key) < order_rank(g, key)'],
    ['s.index.items[i].key < row.key', 'order_rank(s.graph, s.index.items[i].key) < order_rank(s.graph, row.key)'],
    ['old[prev].key < key', 'order_rank(s.graph, old[prev].key) < order_rank(s.graph, key)'],
  ]) {
    need(code.includes(before),`missing keyed order hook: ${before}`);
    code=code.replaceAll(before,after);
  }
  return code;
}
