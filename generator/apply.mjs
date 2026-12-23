import {applyHooks} from './apply-hooks.mjs';

// The compact store addresses invalidation by occurrence, not by position.
// The token is dense even for sparse/string business keys and does not
// change when the source order or visible subsequence changes.
export function applyRuntime(code, need) {
  const edits=[];
  const sub=(...edit)=>edits.push(edit);
  const touchedLine='    touched: Vec<i64> = [], all_visible: bool = false, all_count: bool = false, all_row: bool = false,';
  sub(touchedLine,`    touch_prefix: u64 = 0, touch_peak: u64 = 0, touch_pages: Map<u64,u64> = Map.new<u64,u64>(), touch_words: Vec<u64> = [], touch_active: Vec<u64> = [],\n${touchedLine}`);
  sub(`priv fn touch(mut g: Graph, key: i64) {
    if key > 0 && !g.touched.contains(key) { g.touched.push(key) }
}`,`priv fn mark_dirty(mut g: Graph, key: i64, mask: u8) {
    if key <= 0 || mask == 0 { return }
    let token = (key - 1).to_u64()
    let page = token / 16
    // Prefix pages are their own slots. Once a gap sends a page to the
    // sparse directory, later pages must not displace its allocated slot.
    let known: Option<u64> = if page < g.touch_prefix { .Some(page) }
        else if page == g.touch_prefix && page == g.touch_words.len() { .None }
        else { g.touch_pages.lookup(page) }
    let slot = if known is .Some(found) { found } else {
        let append = g.touch_words.len()
        g.touch_words.push(0)
        if page == g.touch_prefix && append == g.touch_prefix { g.touch_prefix += 1 }
        else { g.touch_pages.insert(page, append) }
        append
    }
    let shift = (token % 16) * 4
    if g.touch_words[slot] == 0 { g.touch_active.push(slot) }
    let old = (g.touch_words[slot] >> shift) & 15
    if old == 0 { g.touched.push(key) }
    g.touch_words[slot] |= mask.to_u64() << shift
}
// The extra bit covers a potential record rebind by a transaction overlay.
// A typed field write never needs to follow the list back to its record.
priv fn touch(mut g: Graph, key: i64) { mark_dirty(mut g, key, 15) }
priv fn touched(g: Graph, key: i64) -> u8 {
    if g.touched.is_empty() { return 0 }
    let token = (key - 1).to_u64()
    let page = token / 16
    let slot = if page < g.touch_prefix { page } else {
        let .Some(found) = g.touch_pages.lookup(page) else { return 0 }
        found
    }
    ((g.touch_words[slot] >> ((token % 16) * 4)) & 15).to_u8()
}
priv fn clear_dirty(mut g: Graph) {
    // Zero only pages represented in this batch. Previously allocated
    // words and the sparse directory are reusable across arbitrary turns.
    for slot in g.touch_active { g.touch_words[slot] = 0 }
    g.touch_active.clear()
    g.touched.clear()
}
priv fn trim_dirty_history(mut g: Graph, live: u64) {
    g.touch_peak = std.num.max(live, g.touch_peak)
    if live != 0 && g.touch_words.len() <= std.num.max(4096, 2 * g.touch_peak) { return }
    // Only between batches: a slot must survive until every mask is read.
    // Rebuild the zero-based prefix only if the new touch history allows it.
    assert g.touch_active.is_empty() && g.touched.is_empty()
    g.touch_prefix = 0
    g.touch_peak = live
    g.touch_pages = Map.new<u64,u64>()
    g.touch_words = []
    g.touch_active = []
}`);
  sub('    if key != 0 { touch(mut g, key) }','    if key != 0 { mark_dirty(mut g, key, g.nodes[id].row_mask); return }');
  sub('    s.graph.touched.clear()',`    clear_dirty(mut s.graph)
    trim_dirty_history(mut s.graph, s.index.items.len())`);
  sub('    s.index.items.reserve(n)',`    s.graph.touch_peak = std.num.max(n, s.graph.touch_peak)
    s.index.items.reserve(n)`);
  sub('priv fn test_item(mut s: State, mut m: Match, dirty: bool) -> bool {',
      'priv fn test_item(mut s: State, mut m: Match, dirty: u8, rebound: bool) -> bool {');
  sub('    if dirty || s.graph.all_row { m.dirty = s.serial }','    if (dirty & 4) != 0 || s.graph.all_row { m.dirty = s.serial }');
  const rebindLine='        for cell_id in s.graph.heap.data[m.record].cells { s.graph.nodes[cell_id].record_key = m.key }';
  sub(`    if dirty {\n${rebindLine}`,`    if rebound {\n${rebindLine}`);
  sub('    if dirty || s.graph.all_visible {','    if (dirty & 1) != 0 || s.graph.all_visible {');
  sub('    if dirty || s.graph.all_count {','    if (dirty & 2) != 0 || s.graph.all_count {');
  sub('        let _ = test_item(mut s, mut item, true)','        let _ = test_item(mut s, mut item, 7, true)',2);
  sub(`        let dirty = !retained || item.record != r || s.graph.touched.contains(key)
        item.record = r
        let _ = test_item(mut s, mut item, dirty)`,`        let rebound = !retained || item.record != r
        let dirty = if rebound { 7u8 } else { touched(s.graph, key) }
        item.record = r
        let _ = test_item(mut s, mut item, dirty, rebound)`);
  sub(`            let dirty = s.graph.touched.contains(item.key)
            if dirty { item.record = record_at(s.graph, list, i) }
            let _ = test_item(mut s, mut item, dirty)`,`            let dirty = touched(s.graph, item.key)
            let record = if (dirty & 8) != 0 { record_at(s.graph, list, i) } else { item.record }
            let rebound = record != item.record
            item.record = record
            let _ = test_item(mut s, mut item, dirty, rebound)`);
  sub(`        for i in 0..s.graph.touched.len() {
            let key = s.graph.touched[i]
            let k = lower_bound(s.graph, s.index.items, key)
            if k == s.index.items.len() || s.index.items[k].key != key { continue }
            let item = s.index.items[k]
            item.record = record_at(s.graph, list, k)
            if test_item(mut s, mut item, true) { merge = true }
            s.index.items[k] = item
            if !merge && item.visible { let j = row_index(s.graph, s.page.rows, key); patch_item(mut s, j, item) }
        }`,`        let hints = PointHints { exit: s.index.items.len(), enter: s.index.items.len() }
        for i in 0..s.graph.touched.len() {
            let key = s.graph.touched[i]
            let k = row_offset(s, key)
            if k == s.index.items.len() { continue }
            let item = s.index.items[k]
            let dirty = touched(s.graph, key)
            let record = if (dirty & 8) != 0 { record_at(s.graph, list, k) } else { item.record }
            let rebound = record != item.record
            item.record = record
            let before = item.visible
            if test_item(mut s, mut item, dirty, rebound) {
                merge = true
                if before {
                    hints.exit = std.num.min(hints.exit, k)
                    hints.exits += 1
                } else {
                    hints.enter = std.num.min(hints.enter, k)
                    hints.enters += 1
                }
            }
            s.index.items[k] = item
        }
        if merge && s.options.block_size == 0 && point_membership_fits(s, hints) &&
           prepare_point_membership(mut s) {
            let plan = plan_point_membership(s)
            point_membership(mut s, move plan)
            merge = false
        } else if !merge {
            // A pure patch need not sort or traverse the whole list.
            for key in s.graph.touched {
                if (touched(s.graph, key) & 4) == 0 { continue }
                let k = row_offset(s, key)
                if k == s.index.items.len() || !s.index.items[k].visible { continue }
                let j = row_index(s.graph, s.page.rows, key)
                patch_item(mut s, j, s.index.items[k])
            }
        }`);
  sub('priv fn refresh(mut s: State) -> bool {',`// Window mode may capture the fallback for a retiring anchor before edits.
priv fn prepare_point_membership(mut s: State) -> bool { true }

@derive(Copy)
priv struct PointEdit { item: Match, at: u64, rank: u64 = 0 }
priv struct PointPlan {
    exits: Vec<PointEdit> = [], enters: Vec<PointEdit> = [], patches: Vec<Match> = []
}
priv struct PointHints { exit: u64, enter: u64, exits: u64 = 0, enters: u64 = 0 }
priv fn point_lookup_cost(n: u64) -> u64 {
    let cost: u64 = 4
    let left = n
    while left > 0 { cost += 1; left >>= 1 }
    cost
}
// Charge the lookup/sorting work and the non-Copy suffix moves, not just the
// journal size. The mandatory predicate pass supplies the first exit/entry;
// at most two rank searches decide before either planner or merge runs.
// Mixed entries/exits bound the insertion suffix by its original length.
// Two units for each merge candidate or swap, not hardware timings.
priv fn point_membership_fits(s: State, hints: PointHints) -> bool {
    let n = s.page.rows.len()
    let candidates = s.graph.touched.len()
    let source = s.index.items.len()
    let merge_cost = 2 * (n + source)
    let lookup = point_lookup_cost(std.num.max(n, source))
    if candidates > merge_cost / lookup { return false }
    let left = if hints.exit == source { 0u64 } else {
        n - hints.exits - row_index(s.graph, s.page.rows, s.index.items[hints.exit].key)
    }
    let right = if hints.enter == source { 0u64 } else {
        n - row_index(s.graph, s.page.rows, s.index.items[hints.enter].key)
    }
    let kept = n - hints.exits
    let growth = if kept + hints.enters > s.page.rows.cap() { kept } else { 0u64 }
    2 * (left + right + growth) + candidates * lookup <= merge_cost
}
priv fn plan_point_membership(s: State) -> PointPlan {
    let n = s.page.rows.len()
    let positions: Vec<u64> = Vec.with_capacity(s.graph.touched.len())
    for key in s.graph.touched {
        let k = row_offset(s, key)
        if k != s.index.items.len() { positions.push(k) }
    }
    positions.sort()
    let plan = PointPlan {}
    for k in positions {
        let item = s.index.items[k]
        let j = row_index(s.graph, s.page.rows, item.key)
        let before = j < n && s.page.rows[j].key == item.key
        if !item.visible && before {
            plan.exits.push(PointEdit { item, at: j })
        } else if item.visible && !before {
            let at = j - plan.exits.len()
            plan.enters.push(PointEdit { item, at, rank: at + plan.enters.len() })
        } else if item.visible && item.dirty == s.serial {
            plan.patches.push(item)
        }
    }
    move plan
}

// Pack exits forward and grow entrants backward. Each survivor shifts at
// most once in each direction, not once per edit; only entrants are
// projected. Preserve ascending final Insert ranks and Patch indices.
priv fn point_membership(mut s: State, move plan: PointPlan) {
    if !plan.exits.is_empty() {
        let write = plan.exits[0].at
        let next: u64 = 0
        for read in write..s.page.rows.len() {
            if next < plan.exits.len() && read == plan.exits[next].at {
                s.changes.push(.Remove(write, plan.exits[next].item.key))
                next += 1
            } else {
                if write != read { s.page.rows.swap(write, read) }
                write += 1
            }
        }
        s.page.rows.truncate(write)
    }
    if !plan.enters.is_empty() {
        let read = s.page.rows.len()
        s.page.rows.reserve(plan.enters.len())
        for _ in plan.enters { s.page.rows.push(Row {}) }
        let write = s.page.rows.len()
        let next = plan.enters.len()
        while next > 0 {
            next -= 1
            let edit = plan.enters[next]
            while read > edit.at {
                read -= 1
                write -= 1
                s.page.rows.swap(write, read)
            }
            write -= 1
            assert write == edit.rank
            let value = project_item(mut s.graph, .Ref(edit.item.record))
            s.page.rows[write] = move value
            s.projected += 1
        }
        for edit in plan.enters { s.changes.push(.Insert(edit.rank, edit.item.key)) }
    }
    for item in plan.patches {
        let rank = row_index(s.graph, s.page.rows, item.key)
        patch_item(mut s, rank, item)
    }
}
priv fn refresh(mut s: State) -> bool {`);
  return applyHooks(code,edits,need);
}
