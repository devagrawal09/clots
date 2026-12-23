import {resolvedPalettes} from './catalog.mjs';
import {applyHooks} from './apply-hooks.mjs';

// Typed writes and the height cache must agree about geometric dependencies.
export function geometryPorts(ir,need) {
  const palettes=resolvedPalettes(ir.host,need);
  return ir.rowPorts.filter(p=>{
    const node=ir.row[p.node-1];
    return (p.port==='Text' && (node.wrap || node.hug)) ||
      (p.port==='Style' && Object.values(palettes).some(styles=>
        styles[p.active-1].geometry!==styles[p.normal-1].geometry));
  });
}

// An explicit host policy selects this one For site. The full target has no
// dependency on it; only opt-in builds include the separate window emitter.
export function windowTarget(code,ir,template,need) {
  const ranges=ir.rootPorts.filter(p=>p.port==='Rows');
  need(ranges.length===1 && !ir.gate,'window site requires one persistent bounded Scroll with a keyed For');
  const feed=ir.root[ranges[0].node-1];
  const at=`window site ${feed.name}`;
  need(feed.kind==='Scroll' && feed.h>0 && !feed.wrap && !feed.hug,`${at}: unbounded scroll`);
  need(!ir.rootPorts.some(p=>p.port==='Show'),`${at}: extra conditional sibling requires scoped window ownership`);
  need(ir.hosted,`${at}: building only the visible rows needs a tracker that asks the program around it for new rows`);
  need(ir.row[0].kind==='Row' && ir.row[0].h>=0 && !ir.row[0].hug,`${at}: unproved row advance`);
  need(!ir.row.some(n=>n.kind==='Scroll'),`${at}: nested windowed list`);
  let top=0;
  for(let i=ranges[0].node;i>1;) {
    const parent=ir.root[i-1].parent;
    const group=ir.root[parent-1];
    need(group && ['Col','Row'].includes(group.kind) && !group.wrap,`${at}: unproved ancestor clip`);
    for(let j=parent;j<i-1;j++) if(ir.root[j].parent===parent && group.kind==='Col') top+=ir.root[j].h;
    i=parent;
  }
  const probes=[], copies=[];
  for(const p of ir.rowPorts) {
    if(p.port!=='Bind') copies.push(`${p.field}: row.${p.field}${p.port==='Text'?'.clone()':''}`);
    if(p.port==='Text') probes.push(`probe_text(mut probe, ${p.node}, row.${p.field})`);
    else if(p.port==='Style') probes.push(`probe.values.push(clots.WindowValue { local: ${p.node}, style: if row.${p.field} { ${p.active} } else { ${p.normal} } })`);
    else need(p.port==='Bind',`${at}: unsupported dynamic eligibility ${p.port}`);
  }
  const points=n=>Number.isInteger(n)?`${n}.0`:String(n);
  // Template-local boxes and wrap constraints are immutable; the probe
  // separately keys viewport width, font revision and template. Compare
  // every emitted non-paint field, including an explicit vs default font.
  const palettes=resolvedPalettes(ir.host,need);
  const themeHeight=palettes.light.some((style,i)=>style.geometry!==palettes.dark[i].geometry);
  const declaration=ir.host.window;
  let estimate='.None', estimateBytes='0u64';
  const signatures=geometryPorts(ir,need).map(p=>`saved.${p.field} == row.${p.field}`);
  if(declaration) {
    const e=declaration.estimate;
    need(declaration.site===feed.rule && !!ir.row[0].wrap,`${at}: estimate must target the wrapping run`);
    if(e.kind==='constant') estimate=`.Some(${points(e.points)})`;
    else {
      const ports=ir.rowPorts.filter(p=>p.port==='Text' && ir.row[p.node-1].rule===e.element);
      need(ports.length===1,`${at}: estimate needs one dynamic text port ${e.element}`);
      const p=ports[0], n=ir.row[p.node-1];
      need(n.wrap==='text' && n.minus!==undefined,`${at}: estimate requires proved stretch width`);
      estimateBytes=`(if row.deferred { row.estimated_bytes.to_u64() } else { row.${p.field}.len })`;
      estimate=`clots.window_estimate(${estimateBytes}, ui.nonneg_f32(width - ${points(n.minus)}), ${points(e.advance)}, ${points(e.lineHeight)}, ${points(e.minimum)})`;
    }
  }
  template=template.replace('@DECLARED@',String(!!declaration)).replaceAll('@OVER@',points(declaration?.overscan??0))
    .replace('@ESTIMATE_BYTES@',estimateBytes).replace('@CONSTANT_ESTIMATE@',String(declaration?.estimate.kind==='constant'))
    .replace('@ESTIMATE@',estimate).replace('@SIGNATURE@',signatures.join(' && ')||'true');
  const emitter=template.replaceAll('@COPY@',copies.join(', ')).replaceAll('@DARK@',themeHeight?'state.dark':'false').replace('@THEME_REPAIR@',themeHeight?' || state.dark != g.page.head.dark':'').replace('@PROBES@',probes.join('\n        ')).replaceAll('@HEIGHT@',points(ir.row[0].h))
    .replace('@VIEW@',points(feed.h)).replace('@TOP@',points(top));
  // Physical input is admitted only through the current resident generation.
  // The public action helper instead names a logical occurrence.
  const start=code.indexOf('    if b.owner != b.instance.slot');
  const end=code.indexOf('    let previous = latest_call(s)',start);
  need(start>0 && end>start,`${at}: window dispatch requires hosted events`);
  const admission=`    if !s.out.windowed {
${code.slice(start,end)}    } else if b.site <= ROOT_SITES {
        if b.instance != ROOT || key != 0 || b.owner != 1 { return false }
    } else {
        if key == 0 || key > 9223372036854775807u64 || b.owner != key + 1 { return false }
        if logical {
            let i = row_offset(s, key.to_i64())
            if i == source_length(s) || !s.index.items[i].visible { return false }
        } else if !(for seat in s.out.seats {
            if seat.point.row.key == key && seat.instance == b.instance { break true }
        } else { false }) { return false }
    }
`;
  code=(code.slice(0,start)+admission+code.slice(end))
    .replace('struct Output {','struct Output {\n    unseen_paint: bool = false, order_changed: bool = false, order_anchor: clots.WindowAnchor = clots.WindowAnchor {}\n    anchor: clots.WindowAnchor = clots.WindowAnchor {}, before: clots.WindowAnchor = clots.WindowAnchor {}, after: clots.WindowAnchor = clots.WindowAnchor {}\n    previous: Map<i64,u64> = Map.new<i64,u64>()\n    vlist: bool = false, scroll_anchor: UnitAnchor = UnitAnchor {}, offset_units: i64 = -1, explicit_scroll: bool = false, windowed: bool = false, seats: Vec<clots.WindowSeat> = []')
    .replace('    s.out.offset = y\n    true','    s.out.offset = y\n    s.out.offset_units = -1\n    s.out.explicit_scroll = true\n    true')
    .replace('s.out.offset = y; s.out.sent = y', 'if !s.out.explicit_scroll { s.out.offset = y }; s.out.sent = y')
    .replace('        if event.target.key != feed_key().bits { return false }',`        if event.target.key != feed_key().bits || event.offset_units < -1 { return false }
        if event.offset_units >= 0 && (!s.out.vlist || ui.engine.points(event.offset_units) != event.offset) { return false }`)
    .replace('        if !ui_scroll(mut s, event.offset) { return false }',`        if !ui_scroll(mut s, event.offset) { return false }
        s.out.offset_units = event.offset_units`)
    .replace('priv fn dispatch(mut s: State, event: clots.Routed, bytes: Vec<u8>)','priv fn dispatch(mut s: State, event: clots.Routed, bytes: Vec<u8>, logical: bool = false)')
    .replace('if key >= g.out.rows.len()', 'if key > 9223372036854775807u64 || (!g.out.windowed && key >= g.out.rows.len())')
    .replace('if key == 0 { ROOT } else { g.out.rows[key].instance }','if key == 0 || g.out.windowed { ROOT } else { g.out.rows[key].instance }')
    .replace('occurrence: key, owner: instance.slot.to_u64()', 'occurrence: key, owner: if g.out.windowed { key + 1 } else { instance.slot.to_u64() }')
    .replace('dispatch(mut g, event, bytes)','dispatch(mut g, event, bytes, true)');
  // Fold anchor-deletion fallback into existing survivor walks. Replacement
  // alone can permute the old rows; reuse its already-built positions map.
  const hooks=[
    ['    let _ = s.page.rows.try_remove(j)',`    if s.out.anchor.key == item.key.to_u64() {
        if j > 0 { fixed_survivor(mut s.out, s.page.rows[j-1].key, j-1) }
        if j+1 < s.page.rows.len() { fixed_survivor(mut s.out, s.page.rows[j+1].key, j+1) }
    }
    let _ = s.page.rows.try_remove(j)`],
    ['            rows.push(std.mem.replace(mut old[prev], Row {}))',`            fixed_survivor(mut s.out, key, prev)
            rows.push(std.mem.replace(mut old[prev], Row {}))`],
    ['    let first = old.len()\n    for row in move old {',`    let first = old.len()
    let old_rank = 0u64
    for row in move old {
        old_rank += 1`],
    ['            s.page.rows.push(move row)',`            fixed_survivor(mut s.out, row.key, old_rank - 1)
            s.page.rows.push(move row)`],
    ['    for row in old { if row.key != 0',`    if s.out.anchor.key != 0 { s.out.previous = move positions }
    for row in old { if row.key != 0`],
  ];
  for(const [from,to] of hooks) {
    need(code.includes(from),`${at}: missing survivor hook ${from}`);
    code=code.replace(from,to);
  }
  code=applyHooks(code,[
    ['struct Output {','struct Output {\n    appended: u64 = 0, republish: bool = false'],
    ['fn begin_update(mut s: State) {',`fn begin_update(mut s: State) {
    if s.out.windowed && (!s.changes.is_empty() || s.out.order_changed || s.reordered || s.out.appended != 0) {
        // Published seat ranks refer to the last turn, not this intermediate
        // page. Never patch by those ranks after an unpublished permutation.
        window_chain_anchor(mut s)
        s.reordered = true
        s.out.republish = true
    }`],
    ['        s.index.items.push(item)\n        if item.visible { push_item(mut s, item) }',`        s.index.items.push(item)
        if item.visible {
            if s.out.windowed {
                let first = s.graph.heap.data[record].start
                let row = window_logical_row(mut s, item, first)
                s.page.rows.push(move row)
                s.out.appended += 1
            } else { push_item(mut s, item) }
        }`],
    ['priv struct Graph {','priv struct Graph {\n    height_dirty: bool = false'],
    ['    row_mask: u8 = 7','    row_mask: u8 = 23'],
    ['    if key <= 0 || mask == 0 { return }',`    if key <= 0 || mask == 0 { return }
    // Bit 4 is a batch-level dependency, not part of the per-key nibble.
    // Treat overlay rebinds (bit 3) conservatively.
    if (mask & 24) != 0 { g.height_dirty = true }`],
    ['    g.touch_words[slot] |= mask.to_u64() << shift',
     '    g.touch_words[slot] |= (mask.to_u64() & 15) << shift'],
    ['priv fn clear_dirty(mut g: Graph) {','priv fn clear_dirty(mut g: Graph) {\n    g.height_dirty = false'],
    ['        } else if !merge {\n            // A pure patch need not sort or traverse the whole list.',`        } else if !merge && s.out.windowed && (!s.out.wrapping || !s.graph.height_dirty) &&
                  !s.out.order_changed && s.changes.is_empty() && !s.reordered &&
                  s.graph.touched.len() > s.out.seats.len() / 2 {
            // Membership and count have settled. No rank or measurement
            // changed, so only currently leased rows can need a patch.
            s.out.unseen_paint = true
            for seat in s.out.seats {
                let key = seat.point.row.key.to_i64()
                if (touched(s.graph, key) & 4) == 0 { continue }
                let k = row_offset(s, key)
                patch_item(mut s, seat.point.rank, s.index.items[k])
            }
        } else if !merge {
            // A pure patch need not sort or traverse the whole list.`],
    ['priv fn refilter(mut s: State) {',`priv fn refilter(mut s: State) {
    if s.out.windowed && s.out.previous.is_empty() && s.changes.is_empty() {
        window_refilter(mut s)
        return
    }`],
    ['    let diff = !s.changes.is_empty() || s.page.head != next.head',
     '    let diff = s.out.order_changed || s.out.appended != 0 || !s.changes.is_empty() || s.page.head != next.head'],
  ],need);
  const point='priv fn prepare_point_membership(mut s: State) -> bool { true }';
  code=applyHooks(code,[[point,`priv fn prepare_point_membership(mut s: State) -> bool {
    // A pending reorder needs the generic old-rank map. Otherwise inspect
    // only the old anchor and its nearest surviving neighbors.
    if !s.out.previous.is_empty() { return false }
    if s.out.anchor.key == 0 { return true }
    let key = s.out.anchor.key.to_i64()
    let k = row_offset(s, key)
    if k == s.index.items.len() || s.index.items[k].visible { return true }
    let j = row_index(s.graph, s.page.rows, key)
    if j == s.page.rows.len() || s.page.rows[j].key != key { return true }
    for rank in (j + 1)..s.page.rows.len() {
        let candidate = s.page.rows[rank].key
        let at = row_offset(s, candidate)
        if at < s.index.items.len() && s.index.items[at].visible {
            fixed_survivor(mut s.out, candidate, rank)
            break
        }
    }
    for offset in 0..j {
        let rank = j - 1 - offset
        let candidate = s.page.rows[rank].key
        let at = row_offset(s, candidate)
        if at < s.index.items.len() && s.index.items[at].visible {
            fixed_survivor(mut s.out, candidate, rank)
            break
        }
    }
    true
}`]],need);
  return {code,emitter};
}
