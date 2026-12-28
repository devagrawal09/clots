import {readFileSync} from 'node:fs';
import {block, emitter} from './expressions.mjs';
import {regions} from './regions.mjs';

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
const draw = r => `draw_${r.id}(mut app, mut t${args(r)})`;
const drop = r => `release_${r.id}(mut app${args(r)})`;

function emitCell(r, cell, emit) {
  const {id, source, env, e, memo, key} = cell;
  const reads = `${r.path}.reads${id}`;
  const body = [];
  if (memo) body.push('app.heap.tracking = true');
  const result = emit.expr(e, env, body);
  if (memo) body.push('app.heap.tracking = false', `${reads} = std.mem.replace(mut app.heap.reads, [])`);
  if (key) body.push(`if !fresh { let old = fetch(mut app.heap, offset(${source}, 0), false); project(mut app.heap, old, ${result}, ${emit.key(key)}) }`);
  body.push(`if fresh ${block([`${source} = allocate(mut app.heap, .Record)`, `put(mut app.heap, ${source}, 0, ${result})`])} else { store(mut app.heap, offset(${source}, 0), ${result}) }`);
  return [`if fresh${memo ? ` || changed(app.heap, ${reads})` : ''} ${block(body)}`,
    `app.heap.roots.push(${source}.ref_id)`, ...(memo ? [`for dep in ${reads} { app.heap.roots.push(dep.at.owner) }`] : [])];
}

function emitRows(p, hole) {
  const c = p.child, i = c.indices.at(-1), base = c.base, item = `Region${c.id} {}`;
  return [
    `let xs = fetch(mut app.heap, offset(${p.each.source}, 0), false)`,
    'let old: Vec<clots.Inst> = []', 'let values: Vec<Value> = []',
    `for row in ${base} { old.push(row.id); values.push(row.item) }`,
    'let positions = matches(app.heap, values, xs)', `let rows: Vec<Region${c.id}> = []`,
    `for j in positions ${block([`if j == old.len() { rows.push(${item}) }`,
      `else { rows.push(std.mem.replace(mut ${base}[j], ${item})) }`])}`,
    `for ${i} in 0..${base}.len() { if ${c.path}.id.slot != 0 { ${drop(c)} } }`,
    `${base} = move rows`, 'let next: Vec<clots.Inst> = []',
    `for ${i} in 0..${base}.len() ${block([`${c.path}.item = fetch(mut app.heap, offset(xs, ${i}), false)`,draw(c),`next.push(${c.path}.id)`])}`,
    `reconcile(mut t, ${hole}, old, next)`];
}

function emitRegion(r, emit) {
  const {path, id} = r;
  const update = [`let fresh = ${path}.id.slot == 0`,
    `if fresh { ${path}.id = mount(mut app.slots, mut t, ${id}) }`, `let id = ${path}.id`,
    ...r.cells.flatMap(c => emitCell(r,c,emit))];
  const release = [];
  for (const p of r.ports) {
    const hole = `clots.Hole { instance: id, local: ${p.local} }`, c = p.child;
    if (p.type === 'Bind') update.push(`if fresh { t.bind(${hole}, ${p.site}, 0) }`);
    if (p.type === 'Text') {
      const values = p.parts.map(part => emit.expr(part.e ?? {k:'lit',v:part.s},p.env,update));
      const word = values.map(v => '${display(app.heap, ' + v + ')}').join('');
      update.push(`let value = "${word}"`, `text(mut t, ${hole}, mut ${path}.last${p.local}, move value, fresh)`);
    }
    if (p.type === 'Show') {
      release.push(`if ${c.path}.id.slot != 0 { ${drop(c)} }`);
      const x = emit.expr(p.test,p.env,update);
      update.push(`if ${p.invert ? '!' : ''}truth(app.heap, ${x}) ${block([`let entering = ${c.path}.id.slot == 0`, draw(c),
        `if entering { t.show(${hole}, 1, ${c.path}.id) }`])} else if ${c.path}.id.slot != 0 ` +
        block([`t.show(${hole}, 0, clots.Inst {})`, drop(c)]));
    }
    if (p.type === 'Rows') {
      release.push(`for ${c.indices.at(-1)} in 0..${c.base}.len() { ${drop(c)} }`);
      update.push(...emitRows(p, hole));
    }
  }
  return [`priv struct Region${id} ${block(['id: clots.Inst = clots.Inst {}', ...r.fields])}`,
    `priv fn draw_${id}(mut app: App, mut t: clots.Tape${params(r)}) ${block(update)}`,
    `priv fn release_${id}(mut app: App${params(r)}) ${block([...release,
      `app.slots.retired.push(${path}.id.slot)`, `${path} = Region${id} {}`])}`].join('\n');
}

function handler({r, env, event, node}, index, emit) {
  const lines = [`if n.local != ${node} { return false }`];
  for (let a = r; a.parent; a = a.parent) {
    lines.push('let .Some(h) = records.instances[owner.slot.to_u64() - 1].range else { return false }');
    if (a.list) lines.push('let .Some(at) = records.rank(h, owner) else { return false }', `let i${a.id} = at.rank`);
    lines.push('owner = h.instance');
  }
  lines.push(`if ${r.path}.id != n.instance { return false }`);
  emit.invoke(event,env,lines);
  return `${index + 1} => ${block(lines)}`;
}

export function generate(plan) {
  const {templates, sites} = regions(plan), emit = emitter(plan);
  const runtime = ['runtime.blood','values.blood','../order.blood'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/^namespace clots_app\n/, '')).join('\n');
  return {code: `namespace clots_app\n${runtime}
pub struct App {
    priv root: Region1 = Region1 {}
    priv slots: Slots = Slots {}
    priv heap: Heap = Heap {}
    priv pending: clots.Tape = clots.Tape.new()
    revision: u64 = 0
}
pub fn App.new() -> App { App {} }
pub fn App.emit(mut app: App, mut t: clots.Tape) -> bool {
    if app.revision == 0 { app.start(mut t); return true }
    if app.pending.sealed_revision() == 0 { return false }
    t = std.mem.replace(mut app.pending, clots.Tape.new())
    true
}
pub fn App.route(mut app: App, records: clots.Records, event: clots.Routed, bytes: Vec<u8>) -> bool {
    if !(event.kind is .Activate) || event.revision != records.revision { return false }
    let t = clots.Tape.new()
    if !app.click(records, event.target.id, mut t) { return false }
    app.pending = move t
    true
}
pub fn app_catalog() -> clots.Catalog ${block(['let c = clots.Catalog {}', ...templates.map(template), 'move c'])}
${templates.map(r => emitRegion(r,emit)).join('\n\n')}
priv fn render(mut app: App, mut t: clots.Tape) {
    app.revision += 1
    t.begin(app.revision)
    draw_1(mut app, mut t)
    t.commit()
    collect(mut app.heap)
    app.slots.free.append_move(std.mem.replace(mut app.slots.retired, []))
}
pub fn App.start(mut app: App, mut t: clots.Tape) {
    assert app.revision == 0
    render(mut app, mut t)
}
pub fn App.click(mut app: App, records: clots.Records, target: clots.Handle, mut t: clots.Tape) -> bool {
    if records.revision != app.revision || target.slot == 0 || target.slot.to_u64() > records.nodes.len() { return false }
    let n = records.nodes[target.slot.to_u64() - 1]
    if n.id != target || !(n.action is .Press) || (n.flags & ui.DISABLED) != 0 { return false }
    let owner = n.instance
    match n.binding.site ${block([...sites.map((s,i) => handler(s,i,emit)), '_ => return false'])}
    publish(mut app.heap)
    render(mut app, mut t)
    true
}
`};
}
