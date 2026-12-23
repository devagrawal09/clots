export function appendHeldProbes(k, {slot, expr, block}, parts) {
  const probeCalls=k.filters.map((_,i)=>'        let _ = probe_test_'+i+'(mut g, item)');
  // Ordinary memo nodes would join a held list when an actually observed
  // predicate input is edited. Re-establish that dynamic dependency on the
  // rare held-base path, without subscribing every row on ordinary updates.
  const candidates=[...k.deps].filter(([,d])=>[...d.watch].some(w=>w!=='row')).map(([n])=>n).map(name=>`cell == ${slot(name)}`);
  // Match only declarations emitted by expr, never a substring of RX text.
  const observe=s=>s.replace(/^(\s*let v\d+ = )read\(mut g, (v?\d+), 0\)$/gm,'$1predicate_read(mut g, $2)');
  const probes=parts.slice(1).map(s=>observe(s.replace('fn test_', 'fn probe_test_')));
  // The common transaction pass stages derived answers in dependency
  // order. Probes observe those slots directly, never their transitive
  // inputs; an unchanged memo must not invalidate its readers.
  const probeMap=k.mapped && k.mapped.body.op!=='local';
  if(probeMap) {
    // A pure record mapper may short-circuit field reads just like a
    // filter. Its result cannot escape this probe. Keep the branch and
    // operand evaluation but do not allocate unused record handles.
    const lines=[];
    const mapped=expr(k.mapped.body,lines,'0',new Map([[k.mapped.param,'item']]));
    const body=block([...lines,`let _ = ${mapped}`]).replace(/^(\s*let v\d+ = )pack\(mut g, .+\)$/gm,'$1Value.Empty');
    probes.push(`priv fn probe_map(mut g: Graph, item: Value) ${observe(body)}`);
  }
  // A held pass can visit different rows and conditional branches from the
  // displayed pass. Track those scalar reads in the runtime's per-guess set.
  // Only a subsequent edit joins the holder; probing alone never joins it.
  // Direct reads, source lengths and identity maps have no row-field or
  // scalar dependencies to discover. The lane still joins on base edits
  // in observe_write(); a held list must not induce an empty per-row scan.
  if(!probeCalls.length && !probeMap) parts.push(`priv fn capture_inputs(mut g: Graph, cell: u64) {}
priv fn probe_index(mut g: Graph, cell: u64) {}`);
  else parts.push(...probes,`priv fn index_read(g: Graph, id: u64) -> Value {
    if g.index_tx != 0 { return draft(g, id, g.index_tx) }
    g.nodes[id].value.clone()
}
priv fn predicate_read(mut g: Graph, id: u64) -> Value {
    if g.index_tx != 0 {
        // Only source slots survive collection. Probe live row cells below
        // by identity, never keep their recyclable ids in truth_inputs.
        if !g.nodes[id].data && !g.actions.truth_inputs.contains(id) { g.actions.truth_inputs.push(id) }
    } else if g.probe_cell == id { g.probe_seen = true }
    index_read(g, id)
}
priv fn observe_index(mut g: Graph, list: u64) {
    let n = number(index_read(g, g.heap.data[list].length)).to_u64()
    for j in 0..n {
        let item = index_read(g, element_cell(g, list, j))
${probeCalls.join('\n')}${probeMap?'\n        if g.index_tx == 0 { probe_map(mut g, item) }':''}
        if g.index_tx == 0 && g.probe_seen { break }
    }
}
priv fn capture_inputs(mut g: Graph, cell: u64) {
    for i in 0..g.actions.lanes.len() {
        let lane = g.actions.lanes[i]
        if !g.actions.held_lanes.contains(lane.shown) || lane.tx == 0 || lane.tx != g.actions.dispatch || !g.nodes[lane.base].data { continue }
        g.index_tx = lane.tx
        let list = ref_id(draft(g, lane.base, lane.tx))
        observe_index(mut g, list)
        g.index_tx = 0
    }
}
priv fn probe_index(mut g: Graph, cell: u64) {
    if !g.nodes[cell].data && !(${candidates.join(' || ')||'false'}) { return }
    for i in 0..g.actions.lanes.len() {
        let lane = g.actions.lanes[i]
        if !g.actions.held_lanes.contains(lane.shown) || lane.tx == 0 || !g.nodes[lane.base].data { continue }
        g.probe_cell = cell
        g.probe_seen = false
        let list = ref_id(g.nodes[lane.shown].value)
        observe_index(mut g, list)
        if g.probe_seen { join(mut g.actions, lane.tx) }
    }
}`);

}
