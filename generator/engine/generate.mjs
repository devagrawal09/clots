import {readFileSync} from 'node:fs';
import {block, emitter, quote} from './expressions.mjs';
import {styleCode, stylePrelude} from './styles.mjs';
import {hostPrelude} from './hosts.mjs';
import {unicodeTables} from './unicode.mjs';
import {prepareOwners, takeOwners} from './owners.mjs';
import {regions} from './regions.mjs';

// Presentation is separate from instance lifetime and expression lowering.
function template(r) {
  const lines = ['let t = clots.Template {}'];
  for (const [i, n] of r.nodes.entries()) {
    const shape = {
      Rule: 'kind: .Col { align: .Start }, decorative: true, box: ui.Box { w: .Fill, h: ui.Sizing.fixed(1.0) }',
      Break: 'kind: .Col { align: .Start }, decorative: true, box: ui.Box { w: .Fill, h: .Hug }',
      Boundary: 'kind: .Col { align: .Start }, role: .Some(.Group), box: ui.Box.fill()',
      Pressable: 'kind: .Col { align: .Start }, role: .Some(.Button), action: .Press, box: ui.Box { w: .Fill, h: .Hug }',
      Col: `kind: .Col { align: .Start }, role: .Some(.${n.role ?? 'Group'}), box: ui.Box { w: .Fill, h: .Hug }`,
      Text: `kind: .Text, role: .Some(.${n.role ?? 'Label'}), box: ui.Box.fixed(180.0, 24.0)`,
      Check: 'kind: .Button, checkbox: true, box: ui.Box.fixed(20.0, 20.0)',
      Field: 'kind: .Button, role: .Some(.TextField), action: .Field, box: ui.Box.fixed(180.0, 32.0)',
      Button: 'kind: .Button, role: .Some(.Button), action: .Press, box: ui.Box.fixed(180.0, 32.0)',
    }[n.kind];
    const attrs = ['form','submit','submit_click','multiline'].filter(k=>n[k]).map(k=>`, ${k}: true`).join('');
    const ax = n.axRole ? `, ax_role: .Some(.${n.axRole})` : n.axPresentation ? ', ax_presentation: true' : '';
    if (n.hint) lines.push(`let hint = name_span(mut t, ${quote(n.hint)})`);
    lines.push(`let name = name_span(mut t, "n${i + 1}")`,
      `t.nodes.push(clots.Spec { name, parent_local: ${n.parent}, ${shape}${attrs}${ax}${n.hint ? ", label: hint" : ""} })`);
  }
  for (const p of r.ports) lines.push(`t.holes.push(clots.HoleSpec { node: ${p.node}, port: .${p.type}, before_local: ${p.before ?? 0} })`);
  return block([...lines, 'c.templates.push(move t)']);
}

const params = r => r.indices.map(i => `, ${i}: u64`).join('');
const args = r => r.indices.map(i => `, ${i}`).join('');
const draw = r => `draw_${r.id}(mut app, mut t${args(r)})`;
// mapArray parks removed owners on the creator's pending child stack. A
// whole subtree instead unwinds its existing registration links, even after
// a row move. Both begin at the same creator rank used by mounting effects.
const releaseAt = (r,rank) => `release_${r.id}(mut app, ${rank}${args(r)})`;
const detach = (r,creator) => `let cause = ${creator}
let order = sequence(mut app.heap)
let removal = unwind(cause, order)
${releaseAt(r,'removal')}`;
const childRelease = (r,c) => {
  const site = r.observers.findIndex(o=>o.child===c)+1;
  return `let branch = unwind(removal, ${site})
let child_rank = unwind(branch, ${c.path}.registration)
${releaseAt(c,'child_rank')}`;
};

function emitCell(r, cell, emit) {
  const {id, source, env, e, memo, key} = cell;
  const body = [];
  if (e.k === 'await') {
    body.push(`${source} = allocate(mut app.heap, .Record)`, `app.heap.objects[${source}.ref_id].signal = true`, `put(mut app.heap, ${source}, 0, Value {})`,
      `put(mut app.heap, ${source}, 0, number(1.0))`, `put(mut app.heap, ${source}, 0, Value {})`);
    if (key) body.push(`app.heap.objects[${source}.ref_id].projection = ${emit.key(key)}`);
    emit.ask(e,env,source,body);
    return [`if fresh ${block(body)}`, `app.heap.roots.push(${source}.ref_id)`];
  }
  if (memo) body.push('let outside_failure = app.heap.failure', 'app.heap.failure = Value {}', 'app.heap.tracking = true');
  let result = emit.expr(e, env, body);
  if (memo && !key) {
    body.push(`let promoted = if fresh { ${result} } else { promote_forecast(mut app.heap, ${source}, ${result}) }`);
    result = 'promoted';
  }
  if (key) {
    body.push(`let old = if fresh { Value {} } else { app.heap.objects[${source}.ref_id].fields[0].value }`,
      `let projected = project(mut app.heap, old, ${result}, ${emit.key(key)})`);
    result = 'projected';
  }
  if (memo) body.push('app.heap.tracking = false', 'app.heap.failure = outside_failure');
  body.push(`if fresh ${block([`${source} = allocate(mut app.heap, .Record)`, `app.heap.objects[${source}.ref_id].signal = true`,
    ...(memo ? [`app.heap.objects[${source}.ref_id].memo = ${emit.memo(e,env)}`] : []),
    ...(!memo ? [`app.heap.objects[${source}.ref_id].backed = ${result}.tag is .List | .Record`] : []),
    `put(mut app.heap, ${source}, 0, ${result})`])} else { store(mut app.heap, offset(${source}, 0), ${result}) }`);
  if (memo) body.push(`app.heap.objects[${source}.ref_id].memo_reads = std.mem.replace(mut app.heap.reads, [])`);
  return [`if fresh${memo ? ` || memo_changed(mut app, ${source})` : ` && ${source}.ref_id == 0`} ${block(body)}`,
    `app.heap.roots.push(${source}.ref_id)`, ...(memo ? [`watch(mut app.heap, ${source})`, `observe_memo(mut app.heap, ${source}, ${r.path}.floor)`] : [])];
}

function emitRows(p, hole) {
  const c = p.child, i = c.indices.at(-1), base = c.base, item = `Region${c.id} {}`;
  return [
    `let input = fetch(mut app.heap, offset(${p.each.source}, 0), false)`,
    `let xs = text_items(mut app.heap, input, false)`, `app.heap.roots.push(xs.ref_id)`,
    'let old: Vec<clots.Inst> = []', 'let values: Vec<Value> = []',
    `for row in ${base} { old.push(row.id); values.push(row.item) }`,
    'let positions = matches(app.heap, values, xs)', `let rows: Vec<Region${c.id}> = []`,
    `for j in positions ${block([`if j == old.len() { rows.push(${item}) }`,
      `else { rows.push(std.mem.replace(mut ${base}[j], ${item})) }`])}`,
    ...(c.initialize ? takeOwners(c) : []),
    `for ${i} in 0..${base}.len() { if ${c.path}.id.slot != 0 { ${detach(c, `creation(${c.parent.path}.birth, app.heap.objects[${p.each.source}.ref_id].observer, 1)`)} } }`,
    `${base} = move rows`, 'let next: Vec<clots.Inst> = []',
    `for ${i} in 0..${base}.len() ${block([`${c.path}.item = fetch(mut app.heap, offset(xs, ${i}), false)`,`${c.path}.floor = app.heap.objects[${p.each.source}.ref_id].observer.height + 1`,
      `if ${c.path}.id.slot == 0 { ${c.path}.birth = creation(${c.parent.path}.birth, app.heap.objects[${p.each.source}.ref_id].observer, 1) }`,draw(c),`next.push(${c.path}.id)`])}`,
    `reconcile(mut t, ${hole}, old, next)`];
}

// Check mounted standing questions before publishing their input writes.
// This traversal never calls an action or creates a new region.
function questions(r,emit) {
  const lines = [`if ${r.path}.id.slot == 0 { return }`];
  for (const {e,env,source} of r.cells) if (e.k === 'await') {
    const ask = [];
    emit.ask(e,env,source,ask,'group');
    lines.push(`if question_inputs(mut app.heap, ${source}) is .Some(group) ${block(ask)}`);
  }
  for (const {child} of r.ports) if (child) {
    const scan = `reconsider_${child.id}(mut app${args(child)})`;
    lines.push(child.list ? `for ${child.indices.at(-1)} in 0..${child.base}.len() { ${scan} }` : scan);
  }
  if (!r.parent) lines.push('if !app.heap.audience.is_empty() { rearm_waits(mut app) }');
  if (!r.parent && r.initialize) lines.push('let change = app.heap.current', 'app.heap.current = 0',
    'let failure = app.heap.failure', 'app.heap.failure = Value {}', 'prepare_1(mut app)',
    'app.heap.failure = failure', 'app.heap.current = change');
  return `priv fn reconsider_${r.id}(mut app: App${params(r)}) ${block(lines)}`;
}

// Do not enqueue while drawing: a boundary may still dispose its body.
function accessPlan(r,emit) {
  const lines = [`if ${r.path}.id.slot == 0 { return }`];
  if (r.suspendable) lines.push(`if ${r.path}.parked { return }`);
  const hole = p=>`clots.Hole { instance: ${r.path}.id, local: ${p.local} }`;
  for (const {node,env,attrs,hidden,block:space,site,fromContent,open,text,child:c} of r.access) {
    if (text) { lines.push(`name_text(mut names, ${r.path}.last${text})`); continue; }
    if (c) {
      const visit = `names_${c.id}(mut app, mut names${args(c)})`;
      lines.push(c.list ? `for ${c.indices.at(-1)} in 0..${c.base}.len() { ${visit} }` : visit);
      continue;
    }
    if (open && hidden) lines.push(`let hidden${node} = ${r.path}.last${r.ports.find(p=>p.node===node && p.type==='AxHidden').local}`,
      `if hidden${node} { names.hidden += 1 }`);
    if (space) lines.push('name_text(mut names, " ")');
    if (open && site) {
      const port = type=>r.ports.find(p=>p.node===node && p.type===type);
      const control = port('Bind'), disabled = port('Disabled'), mode = port('Submit');
      const canSubmit = mode ? `${r.path}.last${mode.local}` : r.nodes[node-1].submit;
      const label = port('LabelFor');
      const access = port('AccessName');
      const ownName = label && access ? `own_name: .Some(${hole(access)}), ` : '';
      const attr = name=>attrs[name] ? `name_attr(app.heap, ${emit.expr(attrs[name],env,lines)})` : '""';
      lines.push(`name_open(mut names, NameSite { port: ${hole(label ?? access)}, ${ownName}labeled_control: ${!!label}, from_content: ${fromContent}, ` +
        `key: ${attr(control?'id':'for')}, explicit: ${attr('aria-label')}, hint: ${attr('placeholder')}, ` +
        `control: ${control?`.Some(${hole(control)})`:'.None'}${disabled ? `, disabled: ${r.path}.last${disabled.local}` : ''}` +
        `${canSubmit ? `, submitter: ${canSubmit}` : ''} })`);
    }
    if (!open && site) lines.push('let _ = names.stack.try_pop()');
    if (!open && hidden) lines.push(`if hidden${node} { names.hidden -= 1 }`);
  }
  return `priv fn names_${r.id}(mut app: App, mut names: Names${params(r)}) ${block(lines)}`;
}
function refPlan(r,emit) {
  const lines = [`if ${r.path}.id.slot == 0 { return }`];
  if (r.suspendable) lines.push(`if ${r.path}.parked { return }`);
  for (const p of r.ports) {
    if (p.ref) lines.push(`if !${r.path}.bound${p.node} ${block([
      `${r.path}.bound${p.node} = true`, 'let handle = allocate(mut app.heap, .Handle)',
      `app.heap.objects[handle.ref_id].target = clots.Hole { instance: ${r.path}.id, local: ${p.local} }`,
      `app.bindings.push(${emit.ref(p.ref,p.env)})`])}`);
    const c = p.child;
    if (c) {
      const visit = `refs_${c.id}(mut app${args(c)})`;
      lines.push(c.list ? `for ${c.indices.at(-1)} in 0..${c.base}.len() { ${visit} }` : visit);
    }
  }
  return `priv fn refs_${r.id}(mut app: App${params(r)}) ${block(lines)}`;
}
function effectPlan(r, emit) {
  const lines = [`if ${r.path}.id.slot == 0 { return }`];
  for (const {d,env,site,child:c} of r.observers) {
    if (c) {
      const scan = `effects_${c.id}(mut app${args(c)})`;
      lines.push(c.list ? `for ${c.indices.at(-1)} in 0..${c.base}.len() { ${scan} }` : scan);
      continue;
    }
    const inner = new Map(env);
    const body = ['listen(mut app.heap)', 'app.heap.pending_read = false', 'app.heap.loading = false', 'app.heap.failure = Value {}',
      'let inputs = allocate(mut app.heap, .List)'];
    for (const [i,e] of d.inputs.entries()) {
      const value = emit.expr(e,env,body);
      body.push(`let arg${i} = snapshot(mut app.heap, ${value})`, `put(mut app.heap, inputs, 0, arg${i})`);
      inner.set(`$${i}`, {value:`arg${i}`});
    }
    body.push('if app.heap.pending_read || app.heap.loading { inputs = Value {} }',
      `let job = ${emit.callback(d,inner)}`,
      `let birth: Vec<u64> = []`, `for n in ${r.path}.birth { birth.push(n) }`,
      `expect_effect(mut app, ${r.path}.id, ${site}, inputs)`,
      `queue_effect(mut app, Effect { registered: ${r.path}.registered${site}, birth: move birth, owner: ${r.path}.id, site: ${site}, inputs, apply: move job }, ${r.path}.floor)`);
    lines.push(`if true ${block(body)}`);
  }
  return `priv fn effects_${r.id}(mut app: App${params(r)}) ${block(lines)}`;
}

function emitRegion(r, emit) {
  const {path, id} = r;
  const update = [`let fresh = ${path}.id.slot == 0`,
    `if fresh { ${path}.id = mount(mut app.slots, mut t, ${id}); ${path}.registration = sequence(mut app.heap) }`, `let id = ${path}.id`];
  // RX creates an effect's observer at its declaration, before reading the
  // following view. Only evaluation of its delivered inputs waits for refs.
  for (let i = 0; i <= r.cells.length; i++) {
    for (const {site, before} of r.observers) if (before === i)
      update.push(`if fresh { ${path}.registered${site} = sequence(mut app.heap) }`);
    if (i < r.cells.length) update.push(...emitCell(r,r.cells[i],emit));
  }
  for (const group of r.domGroups) if (group.owned) {
    const seen = `${path}.props${group.id}`, reads = ['app.heap.tracking = true'];
    const proposals = `${path}.propsDraft${group.id}`;
    for (const {e,env} of group.reads) reads.push(`let _ = ${emit.expr(e,env,reads)}`);
    reads.push('app.heap.tracking = false', `${seen} = std.mem.replace(mut app.heap.reads, [])`,
      `${proposals} = dom_proposals(mut app, ${seen})`);
    const propUpdate = `dom_props_${group.id}`;
    update.push(`let ${propUpdate} = fresh`,
      `for dep in ${seen} { if latest_input_changed(mut app, dep, false) { ${propUpdate} = true; break } }`,
      `if !${propUpdate} { ${propUpdate} = dom_proposals_changed(mut app, ${seen}, ${proposals}) }`,
      `if ${propUpdate} ${block(reads)}`,
      `for dep in ${seen} { root_read(mut app.heap, dep) }`,
      `for value in ${proposals} { app.heap.roots.push(value.ref_id) }`);
  }
  const release = r.observers.flatMap(({site},i)=>site ?
    [`retire_effect(mut app, ${path}.id, ${site}, removal, ${i+1})`] : []);
  const legends = at => r.legendSteps.filter(s=>s.before === at).map(s=>s.code);
  for (const p of r.ports) {
    update.push(...legends(p.local-1));
    const hole = `clots.Hole { instance: id, local: ${p.local} }`, c = p.child;
    const propUpdate = p.domProps ? `dom_props_${p.domProps}` : 'false';
    if (p.type === 'Presentation') {
      if (p.rule) {
        update.push(`if fresh { t.present(${hole}, clots.Presentation { box: ui.Box { w: .Fill, h: ui.Sizing.fixed(1.0) },
          light: ui.Style { bg: .Some(ui.Theme.light().border) }, dark: ui.Style { bg: .Some(ui.Theme.dark().border) } }) }`);
        continue;
      }
      const kind = r.nodes[p.node-1].kind, last = `${path}.last${p.local}`;
      const box = ['Col','Text','Pressable'].includes(kind) ? 'ui.Box { w: .Fill, h: .Hug }' : 'ui.Box.fixed(180.0, 32.0)';
      const style = p.heights ? `wrapper_${p.local}` : styleCode(p,emit,update,box);
      if (p.heights) update.push(`let ${style} = NativeStyle { box: ui.Box { w: .Fill, h: if ${p.heights.join(' || ')} { .Fill } else { .Hug } } }`);
      if (kind === 'Pressable' || kind === 'Button') update.push(
        `${style}.light = control_surface(${style}.light, ui.Theme.light().text, false)`,
        `${style}.dark = control_surface(${style}.dark, ui.Theme.dark().text, true)`);
      if (p.typography) update.push(`${style} = typography(${style})`);
      update.push(`if fresh || !same_style(${style}, ${last}) ${block([
        `t.present(${hole}, clots.Presentation { box: ${style}.box, light: ${style}.light, dark: ${style}.dark, row: ${style}.row, scroll: ${style}.scroll })`,
        `${last} = ${style}`])}`);
    }
    if (p.type === 'Bind' && p.site) update.push(`if fresh { t.bind(${hole}, ${p.site}, 0) }`);
    if (p.type === 'AxHidden') {
      const value = emit.expr(p.e,p.env,update), last = `${path}.last${p.local}`;
      update.push(`let conceal = display(app.heap, ${value}) == "true"`,
        `if conceal != ${last} { t.state(${hole}, conceal); ${last} = conceal }`);
    }
    if (['Checked','Disabled','Selected','Submit'].includes(p.type)) {
      const value = p.gates ? `flag(${p.gates.map(g => `${g.applies ? `${g.applies} && ` : ''}truth(app.heap, ${emit.expr(g.e,g.env,update)})`).join(' || ')})`
        : emit.expr(p.e,p.env,update);
      const last = `${path}.last${p.local}`;
      const state = p.type === 'Selected' ? `display(app.heap, ${value}) == "true"` :
        p.type === 'Submit' ? `display(app.heap, ${value}) != "button"` : `truth(app.heap, ${value})`;
      update.push(`let state = ${state}`);
      if (p.type === 'Checked') {
        update.push(`let edited = std.mem.replace(mut ${path}.edit${p.node}, .None)`,
          `if fresh || ${propUpdate} || state != ${last} { t.state(${hole}, state); ${last} = state }
          else if edited is .Some(checked) { t.state(${hole}, checked) }`);
      } else update.push(`if fresh || state != ${last} { t.state(${hole}, state); ${last} = state }`);
    }
    if (p.type === 'Text' || p.type === 'Field') {
      // Scope temporary reads to their hole. Otherwise every temporary in
      // every sibling remains nested in the same Blood lexical environment.
      const body = [];
      const values = p.parts.map(part => emit.expr(part.e ?? {k:'lit',v:part.s},p.env,body));
      if (p.type === 'Field' && !p.childDefault && values.length) body.push(`field_value(mut app.heap, ${values[0]})`);
      else body.push(`label(app.heap, [${values.join(', ')}])`);

      const last = `${path}.last${p.local}`;
      update.push(`let value = ${block(body)}`);
      if (p.type === 'Field') {
        // An edit is live even when onInput leaves the authored value alone.
        // Keep it as the editor's last acknowledged text so a later DOM
        // binding run can replace it through the ordinary field write path.
        const replace = p.childDefault ? `(!${path}.dirty${p.node} && value != ${last})` : `(${propUpdate} || value != ${last})`;
        const write = p.domProps
          ? `if !fresh && ${propUpdate} && edited is .Some(_) { t.replace_field(${hole}, ${path}.seen${p.node}, value) }
             else { t.field(${hole}, ${path}.seen${p.node}, value) }`
          : `t.field(${hole}, ${path}.seen${p.node}, value)`;
        update.push(`let edited = std.mem.replace(mut ${path}.edit${p.node}, .None)`,
          `if fresh || ${replace} { ${write}; ${last} = move value }
          else if edited is .Some(draft) { t.field(${hole}, ${path}.seen${p.node}, draft) }`);
      } else update.push(`text(mut t, ${hole}, mut ${last}, move value, fresh)`);
    }
    if (p.type === 'Show') {
      release.push(`if ${c.path}.id.slot != 0 { ${childRelease(r,c)} }`);
      if (p.boundary) {
        const loading = p.boundary === 'loading';
        const kind = loading ? 'loading' : 'failure';
        if (p.rearm) update.push(`let scope_${c.id} = app.heap.scope`, `app.heap.scope = ${p.rearm.source}.ref_id`);
        update.push(`let previous_${c.id} = app.heap.${kind}`,
          `app.heap.${kind} = ${loading ? 'false' : 'Value {}'}`,
          `let entered_${c.id} = ${c.path}.id.slot == 0`, draw(c),
          `let fallback_${c.id} = app.heap.${kind}${loading ? '' : '.ref_id != 0'}`);
        if (p.error) update.push(`if fallback_${c.id} ${block([
          `${p.error} = allocate(mut app.heap, .Record)`, `let reason = app.heap.failure`,
          `put(mut app.heap, ${p.error}, ${emit.key('message')}, reason)`,
          `app.heap.roots.push(${p.error}.ref_id)`])}`);
        update.push(`app.heap.${kind} = previous_${c.id}`);
        if (p.rearm) update.push(`app.heap.scope = scope_${c.id}`,
          `if entered_${c.id} || ${c.path}.parked != fallback_${c.id} ${block([
            `${c.path}.parked = fallback_${c.id}`, `t.show(${hole}, 1, ${c.path}.id, fallback_${c.id})`])}`);
        else update.push(`if entered_${c.id} { t.show(${hole}, 1, ${c.path}.id) }`,
          `if fallback_${c.id} { t.show(${hole}, 0, clots.Inst {}); ${detach(c, `creation(${path}.birth, Observer {}, 0)`)} }`);
        continue;
      }
      // Solid Show owns three computations: condition value, truth memo,
      // and the memo creating the chosen branch. Track the condition reads
      // to account for memo chains feeding that first computation.
      if (!p.fallback) update.push('listen(mut app.heap)');
      const x = p.fallback ? `flag(fallback_${p.fallback})` : emit.expr(p.test,p.env,update);
      const observer = `${path}.show${c.id}`;
      if (!p.fallback) {
        r.fields.push(`show${c.id}: Observer = Observer {}`);
        update.push(`${observer} = show_observer(mut app.heap, ${observer}, ${path}.floor)`);
      }
      update.push(`if ${p.invert ? '!' : ''}truth(app.heap, ${x}) ${block([`let entering = ${c.path}.id.slot == 0`, `${c.path}.floor = ${p.fallback ? `${path}.floor` : `${observer}.height + 3`}`,
        ...(!p.fallback ? [`if entering { ${c.path}.birth = creation(${path}.birth, ${observer}, 3) }`] : []), draw(c),
        `if entering { t.show(${hole}, 1, ${c.path}.id) }`])} else if ${c.path}.id.slot != 0 ` +
        block([`t.show(${hole}, 0, clots.Inst {})`, detach(c,
          `creation(${path}.birth, ${p.fallback ? 'Observer {}' : observer}, 3)`)]));
    }
    if (p.type === 'Rows') {
      release.push(`for ${c.indices.at(-1)} in 0..${c.base}.len() { ${childRelease(r,c)} }`);
      update.push(...emitRows(p, hole));
    }
  }
  update.push(...legends(r.ports.length));
  const drafts = r.domGroups.filter(group => group.owned).map(group => `propsDraft${group.id}: Vec<Value> = []`);
  return [`priv struct Region${id} ${block(['id: clots.Inst = clots.Inst {}', 'floor: u64 = 0', 'registration: u64 = 0', 'birth: Vec<u64> = []', ...r.fields, ...drafts])}`,
    `priv fn draw_${id}(mut app: App, mut t: clots.Tape${params(r)}) ${block(update)}`,
    `priv fn release_${id}(mut app: App, removal: Vec<u64>${params(r)}) ${block([...release,
      `app.slots.retired.push(${path}.id.slot)`, `${path} = Region${id} {}`])}`].join('\n');
}

function handler({r, env, event, node, eventKind, childDefault}, index, emit) {
  const lines = [`if n.local != ${node} || !(event.kind is .${eventKind}) { return false }`];
  for (let a = r; a.parent; a = a.parent) {
    lines.push('let .Some(h) = records.instances[owner.slot.to_u64() - 1].range else { return false }');
    if (a.list) lines.push('let .Some(at) = records.rank(h, owner) else { return false }', `let i${a.id} = at.rank`);
    lines.push('owner = h.instance');
  }
  lines.push(`if ${r.path}.id != n.instance { return false }`);
  if (eventKind === 'Field') {
    lines.push(`if event.field_revision <= ${r.path}.seen${node} { return false }`,
      `${r.path}.seen${node} = event.field_revision`,
      `${r.path}.edit${node} = .Some(std.text.from_utf8_lossy(bytes.view_of()[event.value.at..event.value.at+event.value.len]))`);
    if (childDefault) lines.push(`${r.path}.dirty${node} = true`);
  }
  if (eventKind === 'Checked') lines.push(`${r.path}.edit${node} = .Some(event.checked)`);
  if (eventKind === 'Submit') lines.push(`submit_site_${index+1}(mut app, event${args(r)})`);
  else if (event) {
    lines.push('begin_change(mut app.heap)');
    emit.invoke(event,env,lines);
  }
  return `${index + 1} => ${block(lines)}`;
}

function submitPlans(templates, sites, emit) {
  const forms = sites.flatMap((site, i) => site.eventKind === 'Submit' ? [{...site, i:i+1}] : []);
  const subtrees = new Set([templates[0]]);
  for (const {r} of forms) for (let p = r; p; p = p.parent) subtrees.add(p);
  return [
    ...forms.map(({i, r, event, env}) => {
      const lines = ['begin_change(mut app.heap)', 'let bytes: Vec<u8> = []'];
      emit.invoke(event,env,lines);
      return `priv fn submit_site_${i}(mut app: App, event: clots.Routed${params(r)}) ${block(lines)}`;
    }),
    ...[...subtrees].map(r => {
      const lines = [`if ${r.path}.id.slot == 0 { return false }`];
      for (const {i} of forms.filter(form => form.r === r)) lines.push(
        `if ${r.path}.id == event.target.binding.instance && event.target.binding.site == ${i} { submit_site_${i}(mut app, event${args(r)}); return true }`);
      for (const {child:c} of r.ports) if (subtrees.has(c)) {
        const scan = `if submit_${c.id}(mut app, event${args(c)}) { return true }`;
        lines.push(c.list ? `for ${c.indices.at(-1)} in 0..${c.base}.len() { ${scan} }` : scan);
      }
      return `priv fn submit_${r.id}(mut app: App, event: clots.Routed${params(r)}) -> bool ${block([...lines, 'false'])}`;
    }),
  ].join('\n');
}

export function generate(plan) {
  const {templates, sites} = regions(plan), emit = emitter(plan);
  const runtime = ['runtime.blood','names.blood','effects.blood','styles.blood','questions.blood','changes.blood','latest.blood','dom-bindings.blood','values.blood','text.blood','numbers.blood','../order.blood'].map(f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/^namespace clots_app\n/, '')).join('\n');
  const styles = stylePrelude(emit);
  const {hosts, code:hostCode} = hostPrelude(plan,emit);
  const mailbox = hosts.length ? readFileSync(new URL('mailbox.blood',import.meta.url),'utf8').replace(/^namespace clots_app\n/, '') : '';
  return {hosts, code: `namespace clots_app\n${runtime}
${unicodeTables()}
${styles}
${hostCode}
${mailbox}
pub struct App {
    priv cutoff: Vec<u64> = []
    priv root: Region1 = Region1 {}
    priv effects: Vec<Effect> = []
    priv expected: Vec<Expected> = []
    priv live: Vec<Effect> = []
    priv due: bool = false
    priv bindings: Vec<Callback> = []
    priv commands: Vec<Command> = []
    priv logs: Vec<Vec<u16>> = []
    priv names: Names = Names {}
    priv requests: Vec<Request> = []
    priv serial: u64 = 0
    priv slots: Slots = Slots {}
    priv heap: Heap = Heap {}
    priv pending: clots.Tape = clots.Tape.new()
    priv submission: Option<Submission> = .None
    priv prevented: bool = false
    revision: u64 = 0
}
priv struct Submission { button: clots.Hole, event: clots.Routed }
pub fn App.new() -> App { App {} }
pub fn App.take_logs(mut app: App) -> Vec<Vec<u16>> { std.mem.replace(mut app.logs, []) }
pub fn App.more(app: App) -> bool { app.submission is .Some(_) || app.due }
pub fn App.emit(mut app: App, mut t: clots.Tape) -> bool {
    if app.revision == 0 { app.start(mut t); return true }
    if app.pending.sealed_revision() == 0 {
        if app.due {
            run_effects(mut app, mut t)
            return true
        }
        if std.mem.replace(mut app.submission, .None) is .Some(next) {
            // Let the click's reactive work settle before its default action.
            finish_submission(mut app, next)
            render(mut app, mut t)
            return true
        }
        return false
    }
    t = std.mem.replace(mut app.pending, clots.Tape.new())
    true
}
pub fn App.route(mut app: App, records: clots.Records, event: clots.Routed, bytes: Vec<u8>) -> bool {
    let t = clots.Tape.new()
    if !app.dispatch(records, event, bytes, mut t) { return false }
    app.pending = move t
    true
}
pub fn app_catalog() -> clots.Catalog ${block(['let c = clots.Catalog {}', ...templates.map(template), 'move c'])}
${prepareOwners(templates,emit)}
${templates.map(r => questions(r,emit)).join('\n')}
${templates.map(r => emitRegion(r,emit)).join('\n\n')}
${templates.map(r => accessPlan(r,emit)).join('\n')}
${templates.map(r => refPlan(r,emit)).join('\n')}
${templates.map(r => effectPlan(r,emit)).join('\n')}
${submitPlans(templates,sites,emit)}
priv fn finish_submission(mut app: App, next: Submission) {
    if !enabled_submitter(app.names, next.button) || !submit_1(mut app, next.event) { return }
    reconsider_1(mut app)
    publish(mut app.heap)
}
priv fn evaluate_latest(mut app: App, request: Callback) -> Value {
    match request.site ${block([...emit.memos, '_ => Value {}'])}
}
priv fn apply_job(mut app: App, request: Callback) -> Callback {
    let cleanup = Callback {}
    while true {
        match request.site ${block([...emit.jobs, '_ => { assert false }'])}
        break
    }
    move cleanup
}
priv fn render(mut app: App, mut t: clots.Tape) {
    app.revision += 1
    t.begin(app.revision)
    app.heap.computations.clear()
    app.heap.loading = false
    app.heap.failure = Value {}
    app.heap.audience.clear()
    app.heap.recording = ${templates.some(r=>r.suspendable)}
    draw_1(mut app, mut t)
    app.heap.recording = false
    let names = Names {}
    names_1(mut app, mut names)
    resolve_names(mut t, mut names, app.names)
    app.names = move names
    for command in app.commands { t.ref_action(command.target, command.op) }
    app.commands.clear()
    t.commit()
    refs_1(mut app)
    if app.bindings.is_empty() {
        effects_1(mut app)
        verify_jobs(mut app)
        keep_jobs(mut app)
    } else {
        app.due = true
        for job in app.bindings { for value in job.saved { app.heap.roots.push(value.ref_id) } }
        for e in app.effects {
            app.heap.roots.push(e.inputs.ref_id)
            for link in e.observer.links { root_read(mut app.heap, link.read) }
            for value in e.cleanup.saved { app.heap.roots.push(value.ref_id) }
        }
    }
    for request in app.requests {
        app.heap.roots.push(request.target.ref_id)
        for arg in request.args { app.heap.roots.push(arg.ref_id) }
        for local in request.saved { app.heap.roots.push(local.ref_id) }
    }
    collect(mut app.heap)
    app.slots.free.append_move(std.mem.replace(mut app.slots.retired, []))
}
pub fn App.start(mut app: App, mut t: clots.Tape) {
    assert app.revision == 0
    render(mut app, mut t)
}
pub fn App.click(mut app: App, records: clots.Records, target: clots.Handle, mut t: clots.Tape) -> bool {
    let p = clots.Projection { revision: records.revision }
    let .Some(event) = p.activate(records, target) else { return false }
    app.dispatch(records, event, [], mut t)
}
priv fn App.dispatch(mut app: App, records: clots.Records, event: clots.Routed, bytes: Vec<u8>, mut t: clots.Tape) -> bool {
    if event.revision != app.revision || records.revision != app.revision { return false }
    if event.value.at > bytes.len() || event.value.len > bytes.len() - event.value.at { return false }
    let projection = clots.Projection { revision: records.revision }
    if !projection.admits(records, event) { return false }
    let n = records.nodes[event.target.id.slot.to_u64()-1]
    let owner = n.instance
    app.prevented = false
    match n.binding.site ${block([...sites.map((s,i) => handler(s,i,emit)), '_ => return false'])}
    let button_hole = submit_button_hole(n.binding.site)
    if button_hole != 0 && event.kind is .Activate && !app.prevented {
        if projection.submit_target(records, n.id) is .Some(submit) {
            app.submission = .Some(Submission { button: clots.Hole { instance: n.instance, local: button_hole }, event: submit })
        }
    }
    reconsider_1(mut app)
    publish(mut app.heap)
    render(mut app, mut t)
    true
}
priv fn submit_button_hole(site: u32) -> u32 {
    match site ${block([...templates.flatMap(r => r.ports.filter(p => p.type === 'Bind' && p.site &&
      (r.nodes[p.node-1].submit || r.nodes[p.node-1].dynamicSubmit))
      .map(p => `${p.site} => ${p.local}`)), '_ => 0'])}
}
priv fn resume_action(mut app: App, request: Request, ok: bool, answer: Value) {
    let returned = Value {}
    while true {
        match request.site ${block([...emit.continuations, '_ => { assert false }'])}
        break
    }
}
priv fn field_name(id: u64) -> str {
    match id ${block([...Array.from(emit.fields, ([name,id]) => `${id} => ${quote(name)}`), '_ => ""'])}
}
`};
}
