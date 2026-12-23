import {applyHooks} from './apply-hooks.mjs';
import {provePredicateFacts} from './predicate-facts.mjs';

const valid = 128;
const refilter = 'priv fn window_refilter(mut s: State) {';
const hit = `        let visible = if item.facts >= ${valid} {`;
const miss = '        } else {\n            test_0(mut s.graph, .Ref(item.record))';
const reload = '    if rebound || (s.graph.facts_dirty && (dirty & 1) != 0) { m.facts = window_row_facts(s.graph, m.record) }';

// The whole-filter shortcut has settled count and has an empty row journal.
// Prove the entire predicate can be decided with that count, row-independent
// terms, and checked scalar fields. Do not infer facts from previous visible
// membership (short circuiting can hide either truth value).
export function proveWindowFacts(keyed, items, {slot, str, intern}) {
  const [visible, count] = keyed.filters;
  const proof = provePredicateFacts(visible, count, key => {
    return items[0]?.fields.some(f => f.key === key) && items.every(item => {
      const field = item.fields.find(f => f.key === key)?.value;
      return field?.op === 'literal' && typeof field.value === 'boolean';
    });
  }, 7);
  if (!proof) return;
  const facts = new Map(proof.fields.map((key,i) =>
    [key,{key, offset:items[0].fields.findIndex(f => f.key === key), bit:1 << i}]));
  const invariants = new Map();
  function render(n, hoist = true) {
    if (hoist && n.global && !n.row) {
      const code = render(n, false);
      if (!invariants.has(code)) invariants.set(code, `invariant_${invariants.size}`);
      return invariants.get(code);
    }
    const [left,right] = n.children.map(child => render(child, hoist));
    switch (n.kind) {
      case 'count': return 'item.counted';
      case 'field': return `(item.facts & ${facts.get(n.data).bit}) != 0`;
      case 'binary': return `(${left} ${n.data} ${right})`;
      case 'not': return `!(${left})`;
      case 'truth': return `truth(${left})`;
      case 'value': {
        const e = n.data, v = e.value;
        if (e.op === 'read') return `s.graph.nodes[${slot(e.source)}].value`;
        if (typeof v === 'string') return `Value.Text(${str(v)})`;
        if (typeof v === 'boolean') return `Value.Flag(${v})`;
        return `Value.Num(${v})`;
      }
    }
  }
  const predicate = render(proof.root);
  return {predicate, usesCount:proof.usesCount, facts: [...facts.values()].map(f=>({...f,id:intern(f.key)})),
    invariants: [...invariants].map(([code,name]) => `    let ${name} = ${code}\n`).join('')};
}

export function windowFacts(code, ir, proof, need) {
  if (!proof) return code;
  const {facts, invariants, predicate} = proof;
  const start = code.indexOf(`\n${refilter}\n`);
  const end = code.indexOf('\n}\n', start);
  need(start >= 0 && end > start, 'missing window refilter for predicate facts');
  const body = code.slice(start + 1,end);
  const predicateSite = /^        let record = item\.record\n        let first = s\.graph\.heap\.data\[record\]\.start\n        let visible = [^\n]+$/m;
  need(predicateSite.test(body), 'missing window predicate fact hook');
  const entrant = '                rows.push(window_logical_row(mut s, item, first))';
  need(body.includes(entrant), 'missing logical row entrant for predicate facts');
  const replacement = body.replace(predicateSite, () => facts.length ? `${hit}
            ${predicate}
${miss}
        }` : `        let visible = ${predicate}`).replace(/^    let invariant_\d+ = [^\n]*\n/gm, '').replace(
    entrant, `                let first = s.graph.heap.data[item.record].start\n${entrant}`);
  code = code.slice(0,start + 1) + replacement.replace(`${refilter}\n`, () => `${refilter}\n${invariants}`) + code.slice(end);
  if (!facts.length) return code;

  const dense = facts.map(({offset,bit}) =>
    `    if g.nodes[first + ${offset}].value is .Flag(flag) {
        if flag { bits |= ${bit} }
    } else { return 0 }`).join('\n');
  const sparse = facts.map(({id,bit}) =>
    `        if key == ${id} && (found & ${bit}) == 0 {
            let cell = g.heap.data[record].cells[i]
            if g.nodes[cell].value is .Flag(flag) {
                found |= ${bit}
                if flag { bits |= ${bit} }
            } else { return 0 }
        }`).join('\n');
  const all = facts.reduce((bits, {bit}) => bits | bit, 0);
  const helpers = `// A sparse overlay can have another layout or a non-Flag value.
// An incomplete proof must use the normal evaluator, including short circuiting.
priv fn window_dense_facts(g: Graph, first: u64) -> u8 {
    let bits: u8 = ${valid}
${dense}
    bits
}
priv fn window_row_facts(g: Graph, record: u64) -> u8 {
    let first = g.heap.data[record].start
    if first != 0 { return window_dense_facts(g, first) }
    let bits: u8 = ${valid}
    let found: u8 = 0
    for i in 0..g.heap.data[record].keys.len() {
        let key = g.heap.data[record].keys[i]
${sparse}
  }
    if found == ${all} { bits } else { 0 }
}`;
  const match = code.match(/^    key: i64, record: u64, visible: bool = false, counted: bool = false, [^\n]*dirty: u64 = 0[^\n]*$/m)?.[0];
  need(match, 'missing Match field layout for predicate facts');
  const visibleDirty = '    if (dirty & 1) != 0 || s.graph.all_visible {';
  const edits = [
    // Fill padding adjacent to the other small fields, not before a u64.
    [match, match.replace('counted: bool = false, ', 'counted: bool = false, facts: u8 = 0, ')],
    ['priv struct Graph {','priv struct Graph {\n    facts_dirty: bool = false'],
    ['    row_mask: u8 = 23','    row_mask: u8 = 55'],
    ['    if (mask & 24) != 0 { g.height_dirty = true }',`    if (mask & 24) != 0 { g.height_dirty = true }
    // Bit 5 is batch-wide; bit 3 also covers unknown overlay writes.
    if (mask & 40) != 0 { g.facts_dirty = true }`],
    ['priv fn clear_dirty(mut g: Graph) {','priv fn clear_dirty(mut g: Graph) {\n    g.facts_dirty = false'],
    [visibleDirty, `    // Rebinds replace the proof's record. Otherwise only batches that
    // can write predicate booleans need fact reloads on visibility edits.
${reload}
${visibleDirty}`],
    [refilter, `${helpers}\n${refilter}`],
  ];
  const firstPage = code.match(/^priv fn first_page\(mut s: State\) -> bool \{[\s\S]*?^\}/m)?.[0];
  need(firstPage, 'missing first page for predicate facts');
  if (firstPage.includes('\n        if first != 0 {\n')) {
    const fastMount = firstPage.match(/^            s\.index\.items\.push\(Match \{ key, record, [^\n]+ \}\)$/m)?.[0];
    need(fastMount, 'missing dense mount for predicate facts');
    edits.push([fastMount, fastMount.replace('key, record, ', 'key, record, facts: window_dense_facts(s.graph, first), ')]);
  }
  // The callback writes directly, bypassing changed_cell. Transfer that
  // exact boolean to an already valid fact; leave any unknown record unknown.
  // This hook is needed only when its checked destination is one of ours.
  const membership = '                s.graph.nodes[dest].value = .Flag(selected[i])';
  if (ir.hosted && !ir.keySpec?.direct) {
    const mask = code.match(/^const MATCH_FIELD: u64 = (\d+)$/m);
    need(mask, 'missing hosted membership field for predicate facts');
    const field = facts.find(({id}) => String(id) === mask[1]);
    if (field) edits.push([membership, `${membership}
                let bits = s.index.items[i].facts
                if bits >= ${valid} {
                    s.index.items[i].facts = (bits & ${255 ^ field.bit}) | (if selected[i] { ${field.bit}u8 } else { 0u8 })
                }`]);
  }
  return applyHooks(code, edits, need);
}
