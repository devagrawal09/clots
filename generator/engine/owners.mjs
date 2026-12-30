// Prepare source initializers when their owner is created, before the change
// can be held. No view, binding, subscription or job is published by this pass.
// The same occurrence match used by draw transfers a pending row on release.
import {block} from './expressions.mjs';

const params = r => r.indices.map(i => `, ${i}: u64`).join('');
const args = r => r.indices.map(i => `, ${i}`).join('');
const scan = r => `prepare_${r.id}(mut app${args(r)})`;
const pending = r => `${r.parent.path}.pending${r.id}`;

export function prepareOwners(templates,emit) {
  for (const r of templates.toReversed()) {
    r.initialize = (r.parent && r.cells.some(c=>!c.memo && c.e.k !== 'await')) || r.ports.some(p=>p.child?.initialize);
    if (r.initialize && r.list) r.parent.fields.push(`pending${r.id}: Vec<Region${r.id}> = []`);
  }
  return templates.filter(r=>r.initialize).map(r=>{
    const lines = [], init = [];
    if (r.parent) {
      for (const {source,e,env,memo} of r.cells) {
        if (e.k === 'await') continue;
        const body = [];
        const value = emit.expr(e,env,body,memo?'latest':'birth');
        body.push(`${source} = allocate(mut app.heap, .Record)`, `app.heap.objects[${source}.ref_id].signal = true`,
          `app.heap.objects[${source}.ref_id].backed = ${!memo} && (${value}.tag is .List | .Record)`,
          `put(mut app.heap, ${source}, 0, committed(${value}))`);
        init.push(`if ${memo ? 'true' : `${source}.ref_id == 0`} ${block(body)}`, `app.heap.roots.push(${source}.ref_id)`);
      }
      if (init.length) lines.push(`if ${r.path}.id.slot == 0 ${block(init)}`);
    }
    for (const p of r.ports) {
      const c = p.child;
      if (!c?.initialize) continue;
      const empty = `Region${c.id} {}`;
      if (c.list) {
        const i = c.indices.at(-1), drafts = pending(c), xs = p.each.source, key = c.rowKey && emit.key(c.rowKey);
        const fresh = [`let at = saved[j]`,
          `if at < ${drafts}.len() { ${c.base}.push(std.mem.replace(mut ${drafts}[at], ${empty})) } else { ${c.base}.push(${empty}) }`,
          `let ${i} = ${c.base}.len() - 1`, `${c.path}.item = fetch(mut app.heap, offset(xs, j), true)`,
          `app.heap.roots.push(${c.path}.item.ref_id)`,
          ...(key ? [`${c.path}.identity = row_identity(app.heap, ${c.path}.item, ${key}, j)`,
            `app.heap.roots.push(${c.path}.identity.key.ref_id)`,
            `${c.path}.item_source = row_source(mut app.heap, ${c.path}.item_source, ${c.path}.item)`] : []),
          `let outside = std.mem.replace(mut app.cutoff, [])`,
          `for n in app.heap.objects[${xs}.ref_id].forecast.observer.rank { app.cutoff.push(n) }`,
          scan(c), 'app.cutoff = move outside', `let .Some(row) = ${c.base}.try_pop() else { assert false; return }`, 'next.push(move row)'];
        lines.push(`let future = latest_source(mut app, ${xs})`, 'let xs = text_items(mut app.heap, future, false)',
          key ? 'let values: Vec<RowIdentity> = []' : 'let values: Vec<Value> = []',
          `for row in ${c.base} { values.push(row.${key?'identity':'item'}) }`,
          key ? `let live = match_keyed_rows(app.heap, values, xs, ${key})` : 'let live = matches(app.heap, values, xs)',
          'values.clear()', `for row in ${drafts} { values.push(row.${key?'identity':'item'}) }`,
          key ? `let saved = match_keyed_rows(app.heap, values, xs, ${key}, live, ${c.base}.len())` : `let saved = match_pending(mut app.heap, values, xs, live, ${c.base}.len())`,
          `let next: Vec<Region${c.id}> = []`, `for j in 0..live.len() ${block([
            `let ${i} = live[j]`, `if ${i} < ${c.base}.len() ${key ? block([
              // Only a speculative nested preparation sees this draft item.
              // The published source and its authority remain unchanged.
              `let at = ${c.path}.item_source.ref_id`,
              'let prior = app.heap.objects[at].fields[0].next',
              'let item = fetch(mut app.heap, offset(xs, j), true)',
              'app.heap.objects[at].fields[0].next = committed(item)',
              scan(c),
              'app.heap.objects[at].fields[0].next = prior'
            ]) : `{ ${scan(c)} }`} else ${block(fresh)}`])}`, `${drafts} = move next`);
      } else if (p.test) {
        const test = emit.expr(p.test,p.env,lines,'latest');
        lines.push(`if ${p.invert?'!':''}truth(app.heap, ${test}) { ${scan(c)} } else if ${c.path}.id.slot == 0 { ${c.path} = ${empty} }`);
      } else lines.push(`if ${c.path}.id.slot != 0 { ${scan(c)} }`);
    }
    return `priv fn prepare_${r.id}(mut app: App${params(r)}) ${block(lines)}`;
  }).join('\n');
}

export function takeOwners(c, key) {
  const drafts = pending(c), empty = `Region${c.id} {}`;
  return [`values.clear()`, `for row in ${drafts} { values.push(row.${key?'identity':'item'}) }`,
    key ? `let prepared = match_keyed_rows(app.heap, values, xs, ${key}, positions, old.len())` : 'let prepared = match_pending(mut app.heap, values, xs, positions, old.len())', `for j in 0..positions.len() ${block([
      `let at = prepared[j]`, `if positions[j] == old.len() && at < ${drafts}.len() { rows[j] = std.mem.replace(mut ${drafts}[at], ${empty}) }`])}`];
}
