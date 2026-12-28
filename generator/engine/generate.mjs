import {readFileSync} from 'node:fs';
import {block} from '../plain-expr.mjs';
import {regions, need, expression, own} from './regions.mjs';

// Presentation is separate from instance lifetime and expression lowering.
function template(r) {
  const lines = ['let t = clots.Template {}'];
  for (const [i, n] of r.nodes.entries()) {
    const shape = {
      Col: 'kind: .Col { align: .Start }, role: .Some(.Group), box: ui.Box { w: .Fill, h: .Hug }',
      Text: 'kind: .Text, role: .Some(.Label), box: ui.Box.fixed(180.0, 24.0)',
      Button: 'kind: .Button, role: .Some(.Button), action: .Press, box: ui.Box.fixed(180.0, 32.0)',
    }[n.kind];
    lines.push(`let name = name_span(mut t, "n${i + 1}")`,
      `t.nodes.push(clots.Spec { name, parent_local: ${n.parent}, ${shape} })`);
  }
  for (const p of r.ports) lines.push(`t.holes.push(clots.HoleSpec { node: ${p.node}, port: .${p.type}, before_local: ${p.before ?? 0} })`);
  return block([...lines, 'c.templates.push(move t)']);
}

const params = r => r.indices.map(i => `, ${i}: u64`).join('');
const args = r => r.indices.map(i => `, ${i}`).join('');
const draw = r => `draw_${r.id}(mut app, mut t, dirty${args(r)})`;
const when = reads => [...reads].map(x => `dirty.${x}`).join(' || ');

function emitRegion(r) {
  const {path, id} = r;
  const update = [`let fresh = ${path}.id.slot == 0`,
    `if fresh { ${path}.id = mount(mut app.slots, mut t, ${id}) }`, `let id = ${path}.id`];
  const release = [];
  for (const p of r.ports) {
    const hole = `clots.Hole { instance: id, local: ${p.local} }`;
    const c = p.child, x = p.value;
    if (p.type === 'Bind') update.push(`if fresh { t.bind(${hole}, ${p.site}, 0) }`);
    if (p.type === 'Text') update.push(`if ${['fresh', when(x.reads)].filter(Boolean).join(' || ')} ` +
      block([`let value = ${own(x)}`, `text(mut t, ${hole}, mut ${path}.last${p.local}, move value, fresh)`]));
    if (p.type === 'Show') {
      const drop = `release_${c.id}(mut app${args(c)})`;
      release.push(`if ${c.path}.id.slot != 0 { ${drop} }`);
      const change = `if ${x.code} ${block([`let entering = ${c.path}.id.slot == 0`, draw(c),
        `if entering { t.show(${hole}, 1, ${c.path}.id) }`])} else if ${c.path}.id.slot != 0 ` +
        block([`t.show(${hole}, 0, clots.Inst {})`, drop]);
      const guard = ['fresh', when(x.reads), when(c.reads)].filter(Boolean).join(' || ');
      update.push(`if ${guard} ${block([change])}`);
    }
    if (p.type === 'Rows') {
      // List seeds are immutable in this slice. Each position is one distinct occurrence.
      need(x.owner, 'for requires a list source');
      const i = c.indices.at(-1);
      release.push(`for ${i} in 0..${c.base}.len() { release_${c.id}(mut app${args(c)}) }`);
      const enter = [`let item = ${x.code}[${i}].clone()`,
        `${c.base}.push(Region${c.id} { item: move item })`, draw(c),
        `t.insert(${hole}, ${c.path}.id, clots.Inst {})`];
      update.push(`if fresh ${block([`for ${i} in 0..${x.code}.len() ${block(enter)}`])}` +
        (c.reads.size ? ` else if ${when(c.reads)} ${block([`for ${i} in 0..${c.base}.len() { ${draw(c)} }`])}` : ''));
    }
  }
  const fields = ['id: clots.Inst = clots.Inst {}', ...r.fields];
  return [`priv struct Region${id} ${block(fields)}`,
    `priv fn draw_${id}(mut app: App, mut t: clots.Tape, dirty: Dirty${params(r)}) ${block(update)}`,
    `priv fn release_${id}(mut app: App${params(r)}) ${block([...release,
      `app.slots.free.push(${path}.id.slot)`, `${path} = Region${id} {}`])}`].join('\n');
}

function handler({r, env, steps, node}, index) {
  const writes = new Map();
  let next = 0;
  function lower(steps, local) {
    const expr = e => expression(e, {...env, local});
    return steps.map(s => {
      if (s.op === 'let') {
        const x = expr(s.value), code = `v${++next}`;
        local.set(s.bind, {...x, code});
        return `let ${code} = ${own(x)}`;
      }
      if (s.op === 'if') {
        const x = expr(s.test);
        need(x.type === 'bool', 'if requires boolean');
        return `if ${x.code} ${block(lower(s.then, new Map(local)))} else ${block(lower(s.else, new Map(local)))}`;
      }
      need(s.op === 'write' && !s.path && !s.inSetter, `step ${s.op} or store write`);
      const dst = env.read.get(s.source), x = expr(s.value);
      need(dst && dst.type === x.type && dst.type !== 'Vec<str>', `scalar write to ${s.source}`);
      writes.set(dst.field, dst);
      return `next_${dst.field} = ${own(x)}`;
    });
  }
  const body = lower(steps, new Map(env.local));
  const lines = [`if n.local != ${node} { return false }`];
  // Walk only the address of this event. No search for the clicked row.
  for (let a = r; a.parent; a = a.parent) {
    lines.push('let .Some(h) = records.instances[owner.slot.to_u64() - 1].range else { return false }');
    if (a.list) lines.push('let .Some(at) = records.rank(h, owner) else { return false }', `let i${a.id} = at.rank`);
    lines.push('owner = h.instance');
  }
  lines.push(`if ${r.path}.id != n.instance { return false }`);
  // Ordinary reads see the event snapshot; only the final writes are published.
  for (const x of writes.values()) lines.push(`let next_${x.field} = ${own(x)}`);
  lines.push(...body);
  for (const x of writes.values()) lines.push(`dirty.${x.field} = ${x.code} != next_${x.field}`,
    `${x.code} = ${x.type === 'str' ? 'move ' : ''}next_${x.field}`);
  // A handler nested in a branch or row can write its enclosing component.
  // All destinations here belong to that one lexical component.
  const owner = writes.values().next().value?.owner ?? r;
  lines.push('app.revision += 1', 't.begin(app.revision)', draw(owner), 't.commit()');
  return `${index + 1} => ${block(lines)}`;
}

export function generate(plan) {
  const {templates, sites, sources} = regions(plan);
  const runtime = readFileSync(new URL('./runtime.blood', import.meta.url), 'utf8');
  return {code: `${runtime}
priv struct Dirty ${block(sources.map(x => `${x.field}: bool = false`))}
pub struct App { priv root: Region1 = Region1 {}, priv slots: Slots = Slots {}, revision: u64 = 0 }

pub fn app_catalog() -> clots.Catalog ${block(['let c = clots.Catalog {}', ...templates.map(template), 'move c'])}

${templates.map(emitRegion).join('\n\n')}

pub fn App.start(mut app: App, mut t: clots.Tape) {
    assert app.revision == 0
    app.revision = 1
    t.begin(app.revision)
    draw_1(mut app, mut t, Dirty {})
    t.commit()
}

pub fn App.click(mut app: App, records: clots.Records, target: clots.Handle, mut t: clots.Tape) -> bool {
    if records.revision != app.revision || target.slot == 0 || target.slot.to_u64() > records.nodes.len() { return false }
    let n = records.nodes[target.slot.to_u64() - 1]
    if n.id != target || !(n.action is .Press) || (n.flags & ui.DISABLED) != 0 { return false }
    let owner = n.instance
    let dirty = Dirty {}
    match n.binding.site ${block([...sites.map(handler), '_ => return false'])}
    true
}
`};
}
