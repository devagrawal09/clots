import {readFileSync} from 'node:fs';
import {block, emitter, quote} from './expressions.mjs';
import {styleCode, stylePrelude} from './styles.mjs';
import {hostPrelude} from './hosts.mjs';
import {mailboxSource,streamWorkerSource} from './stream-worker.mjs';
import {unicodeTables} from './unicode.mjs';
import {prepareOwners, takeOwners} from './owners.mjs';
import {regions} from './regions.mjs';

// Presentation is separate from instance lifetime and expression lowering.
function template(r) {
  const lines = ['let t = clots.Template {}'];
  for (const [i, n] of r.nodes.entries()) {
    const shape = {
      Boundary: 'kind: .Col { align: .Start }, role: .Some(.Group), box: ui.Box.fill()',
      Stack: 'kind: .Stack, role: .Some(.Group), box: ui.Box.fill()',
      Dialog: 'kind: .Col { align: .Center }, role: .Some(.Dialog), box: ui.Box { w: .Fill, h: .Fill, align: .Center, justify: .Center }, modal: true, tier: 2, blocks_input: true, style_token: 1',
      Col: `kind: .Col { align: .Start }, role: .Some(.${n.role ?? 'Group'}), box: ui.Box { w: .Fill, h: .Hug }`,
      Text: `kind: .Text, role: .Some(.${n.role ?? 'Label'}), box: ui.Box.fixed(180.0, 24.0)`,
      Check: 'kind: .Button, checkbox: true, box: ui.Box.fixed(20.0, 20.0)',
      Field: 'kind: .Button, role: .Some(.TextField), action: .Field, box: ui.Box.fixed(180.0, 32.0)',
      Button: 'kind: .Button, role: .Some(.Button), action: .Press, box: ui.Box.fixed(180.0, 32.0)',
      DragHandle: 'kind: .Text, role: .Some(.Label), box: ui.Box.fixed(180.0, 32.0), drag: .Source',
      Image: 'kind: .Text, role: .Some(.Image), box: ui.Box.fixed(120.0, 120.0), image: true',
      DropTarget: 'kind: .Text, role: .Some(.Label), box: ui.Box.fixed(180.0, 32.0), drag: .Target',
    }[n.kind];
    lines.push(`let name = name_span(mut t, "n${i + 1}")`,
      `t.nodes.push(clots.Spec { name, parent_local: ${n.parent}, ${shape}${n.multiline ? ', multiline: true' : ''} })`);
  }
  for (const p of r.ports) lines.push(`t.holes.push(clots.HoleSpec { node: ${p.node}, port: .${p.type}, before_local: ${p.before ?? 0} })`);
  return block([...lines, 'c.templates.push(move t)']);
}

const params = r => r.indices.map(i => `, ${i}: u64`).join('');
const args = r => r.indices.map(i => `, ${i}`).join('');
const draw = r => `draw_${r.id}(mut app, mut t${args(r)})`;
const detach = r => `release_${r.id}(mut app${args(r)})`;

function emitCell(r, cell, emit) {
  const {id, source, env, e, memo, key} = cell;
  const body = [];
  if (e.k === 'await') {
    const initial = e.init ? emit.expr(e.init,env,body) : 'Value {}';
    body.push(`${source} = allocate(mut app.heap, .Record)`, `app.heap.objects[${source}.ref_id].signal = true`, `put(mut app.heap, ${source}, 0, ${initial})`,
      `put(mut app.heap, ${source}, 0, number(${e.init ? 'QUESTION_FIRST_PAINT' : 'QUESTION_PENDING'}))`, `put(mut app.heap, ${source}, 0, Value {})`,
      `initialize_question_verdict(mut app.heap, ${source})`);
    if (key) body.push(`app.heap.objects[${source}.ref_id].projection = ${emit.key(key)}`);
    if (e.stream) body.push(`register_stream(mut app, ${r.path}.id, ${source})`);
    emit.ask(e,env,source,body);
    return [`if fresh ${block(body)}`, `app.heap.roots.push(${source}.ref_id)`];
  }
  if (memo) body.push('let outside_failure = app.heap.failure',
    'let outside_availability = app.heap.availability', 'let outside_sampling = app.heap.sampling',
    'let outside_loading = app.heap.loading', 'let outside_pending = app.heap.pending_read',
    'app.heap.failure = Value {}', 'app.heap.availability = GraphAvailability {}', 'app.heap.sampling = true',
    'app.heap.tracking = true');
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
  if (memo) body.push('let availability = app.heap.availability', 'app.heap.availability = outside_availability',
    'app.heap.sampling = outside_sampling', 'app.heap.loading = outside_loading',
    'app.heap.pending_read = outside_pending', 'app.heap.tracking = false', 'app.heap.failure = outside_failure');
  body.push(`if fresh ${block([`${source} = allocate(mut app.heap, .Record)`, `app.heap.objects[${source}.ref_id].signal = true`,
    ...(memo ? [`app.heap.objects[${source}.ref_id].memo = ${emit.memo(e,env)}`] : []),
    ...(!memo ? [`app.heap.objects[${source}.ref_id].backed = ${result}.tag is .List | .Record`] : []),
    `put(mut app.heap, ${source}, 0, ${result})`])} else { store(mut app.heap, offset(${source}, 0), ${result}) }`);
  if (memo) body.push(`app.heap.objects[${source}.ref_id].availability = availability`,
    `app.heap.objects[${source}.ref_id].memo_reads = std.mem.replace(mut app.heap.reads, [])`);
  return [`if fresh${memo ? ` || memo_changed(mut app, ${source})` : ` && ${source}.ref_id == 0`} ${block(body)}`,
    `app.heap.roots.push(${source}.ref_id)`, ...(memo ? [`watch(mut app.heap, ${source})`, `observe_memo(mut app.heap, ${source}, ${r.path}.floor)`] : [])];
}

function emitRows(p, hole, emit) {
  const c = p.child, i = c.indices.at(-1), base = c.base, item = `Region${c.id} {}`;
  const key = c.rowKey && emit.key(c.rowKey);
  return [
    `let input = fetch(mut app.heap, offset(${p.each.source}, 0), false)`,
    `let xs = text_items(mut app.heap, input, false)`, `app.heap.roots.push(xs.ref_id)`,
    'let old: Vec<clots.Inst> = []', key ? 'let values: Vec<RowIdentity> = []' : 'let values: Vec<Value> = []',
    `for row in ${base} { old.push(row.id); values.push(row.${key?'identity':'item'}) }`,
    key ? `let positions = match_keyed_rows(app.heap, values, xs, ${key})` : 'let positions = matches(app.heap, values, xs)', `let rows: Vec<Region${c.id}> = []`,
    `for j in positions ${block([`if j == old.len() { rows.push(${item}) }`,
      `else { rows.push(std.mem.replace(mut ${base}[j], ${item})) }`])}`,
    ...(c.initialize ? takeOwners(c, key) : []),
    `for ${i} in 0..${base}.len() { if ${c.path}.id.slot != 0 { ${detach(c)} } }`,
    `${base} = move rows`, 'let next: Vec<clots.Inst> = []',
    `for ${i} in 0..${base}.len() ${block([`${c.path}.item = fetch(mut app.heap, offset(xs, ${i}), false)`,`${c.path}.floor = app.heap.objects[${p.each.source}.ref_id].observer.height + 1`,
      ...(key ? [`${c.path}.identity = row_identity(app.heap, ${c.path}.item, ${key}, ${i})`,
        `app.heap.roots.push(${c.path}.identity.key.ref_id)`,
        `${c.path}.item_source = row_source(mut app.heap, ${c.path}.item_source, ${c.path}.item)`] : []),
      draw(c),`next.push(${c.path}.id)`])}`,
    `reconcile(mut t, ${hole}, old, next)`];
}

// Check mounted standing questions before publishing their input writes.
// This traversal never calls an action or creates a new region.
const containsQuestion = r => r.cells.some(c=>c.e.k === 'await') || r.ports.some(p=>p.child && containsQuestion(p.child));
function questions(r,emit,hasStreams) {
  const lines = [`if ${r.path}.id.slot == 0 { return }`];
  for (const {e,env,source} of r.cells) if (e.k === 'await') {
    const ask = [];
    emit.ask(e,env,source,ask,'group',true);
    lines.push(`if question_inputs(mut app.heap, ${source}) is .Some(group) ${block(ask)}`);
  }
  for (const {child,each} of r.ports) if (child) {
    const scan = `reconsider_${child.id}(mut app${args(child)})`;
    if (child.rowKey && containsQuestion(child)) {
      const i = child.indices.at(-1), key = emit.key(child.rowKey);
      // Rebind the retained owner's checked input before asking its
      // standing questions. Inspect the forecast without adopting every
      // unrelated held source that the root happens to traverse.
      lines.push(`if !${child.base}.is_empty() ${block([
        `let (future, _) = latest_value(mut app, ${each.source})`,
        'let xs = text_items(mut app.heap, future, false)',
        'let old: Vec<RowIdentity> = []',
        `for row in ${child.base} { old.push(row.identity) }`,
        `let positions = match_keyed_rows(app.heap, old, xs, ${key})`,
        `for j in 0..positions.len() ${block([
          `let ${i} = positions[j]`,
          `if ${i} < ${child.base}.len() ${block([
            'let item = fetch(mut app.heap, offset(xs, j), true)',
            `stage_backed_row(mut app.heap, ${child.path}.item_source, item)`
          ])}`
        ])}`
      ])}`);
    }
    lines.push(child.list ? `for ${child.indices.at(-1)} in 0..${child.base}.len() { ${scan} }` : scan);
  }
  if (!r.parent) lines.push(`if !app.heap.audience.is_empty() { rearm_waits(mut app)${hasStreams ? '; rearm_stream_waits(mut app)' : ''} }`);
  if (!r.parent && r.initialize) lines.push('let change = app.heap.current', 'app.heap.current = 0',
    'let failure = app.heap.failure', 'app.heap.failure = Value {}', 'prepare_1(mut app)',
    'app.heap.failure = failure', 'app.heap.current = change');
  return `priv fn reconsider_${r.id}(mut app: App${params(r)}) ${block(lines)}`;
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
      // Sample mode preserves explicit latest reads; no effect subscription survives.
      `let _ = heard(mut app.heap)`,
      `queue_effect(mut app, Effect { owner: ${r.path}.id, site: ${site}, inputs, apply: move job })`);
    lines.push(`if true ${block(body)}`);
  }
  return `priv fn effects_${r.id}(mut app: App${params(r)}) ${block(lines)}`;
}

function emitRegion(r, emit) {
  const {path, id} = r;
  const update = [`let fresh = ${path}.id.slot == 0`,
    `if fresh { ${path}.id = mount(mut app.slots, mut t, ${id}) }`, `let id = ${path}.id`];
  for (const cell of r.cells) update.push(...emitCell(r,cell,emit));
  const release = [];
  for (const p of r.ports) {
    const hole = `clots.Hole { instance: id, local: ${p.local} }`, c = p.child;
    if (p.type === 'Presentation') {
      const kind = r.nodes[p.node-1].kind, last = `${path}.last${p.local}`;
      const box = ['Col','Text'].includes(kind) ? 'ui.Box { w: .Fill, h: .Hug }' : 'ui.Box.fixed(180.0, 32.0)';
      let style;
      if (kind === 'Image') {
        // Unlike ordinary style normalization, invalid authored numeric
        // dimensions produce explicit unavailable image state. Keep the
        // committed tape valid so the next real action can recover.
        const value=emit.expr(p.e,p.env,update),w=`image_w_${p.node}`,h=`image_h_${p.node}`,valid=`image_valid_${p.node}`;
        style=`image_style_${p.node}`;
        update.push(`let ${w} = if ${value}.tag is .Record { native_style_member(mut app.heap, ${value}, STYLE_W) } else { Value {} }`,
          `let ${h} = if ${value}.tag is .Record { native_style_member(mut app.heap, ${value}, STYLE_H) } else { Value {} }`,
          `let ${valid} = ${w}.tag is .Number && ${h}.tag is .Number && ${w}.d.to_f32().is_finite() && ${h}.d.to_f32().is_finite() && ${w}.d.to_f32()>0.0 && ${h}.d.to_f32()>0.0`,
          `let ${style} = NativeStyle { box: if ${valid} { ui.Box.fixed(${w}.d.to_f32(), ${h}.d.to_f32()) } else { ui.Box.fixed(120.0, 32.0) } }`);
      } else style = p.heights ? `wrapper_${p.local}` : styleCode(p,emit,update,box);
      if (p.heights) update.push(`let ${style} = NativeStyle { box: ui.Box { w: .Fill, h: if ${p.heights.join(' || ')} { .Fill } else { .Hug } } }`);
      if (kind === 'Button') update.push(
        `${style}.light = control_surface(${style}.light, ui.Theme.light().text, false)`,
        `${style}.dark = control_surface(${style}.dark, ui.Theme.dark().text, true)`);
      update.push(`if fresh || !same_style(${style}, ${last}) ${block([
        `t.present(${hole}, clots.Presentation { box: ${style}.box, light: ${style}.light, dark: ${style}.dark, row: ${style}.row, scroll: ${style}.scroll })`,
        `${last} = ${style}`])}`);
    }
    if (p.type === 'Bind' && p.site) update.push(`if fresh { t.bind(${hole}, ${p.site}, 0) }`);
    if (['Checked','Disabled'].includes(p.type)) {
      const value = emit.expr(p.e,p.env,update), last = `${path}.last${p.local}`;
      update.push(`let state = truth(app.heap, ${value})`,
        `if fresh || state != ${last} { t.state(${hole}, state); ${last} = state }`);
    }
    if (p.type === 'ImageAsset') {
      const body=[],item=emit.expr(p.e,p.env,body),last=`${path}.last${p.local}`;
      body.push(`if image_valid_${p.node} { image_asset_index(display(app.heap, ${item})) } else { 0u32 }`);
      update.push(`let asset: u32 = ${block(body)}`,
        `if fresh || asset != ${last} { t.image_asset(${hole}, asset); ${last} = asset }`);
    }
    if (p.type === 'DragPayload') {
      const body = [], item = emit.expr(p.e,p.env,body), last = `${path}.last${p.local}`;
      body.push(`assert ${item}.tag is .String`, 'let units: Vec<u16> = []',
        `for unit in app.heap.objects[${item}.ref_id].units { units.push(unit) }`, 'move units');
      update.push(`let value: Vec<u16> = ${block(body)}`,
        `let changed = fresh || value.len() != ${last}.len()`,
        `if !changed { for i in 0..value.len() { if value[i] != ${last}[i] { changed = true; break } } }`,
        `if changed { t.drag_payload(${hole}, value.view_of()); ${last} = move value }`);
    }
    if (['Text','Field','AccessName'].includes(p.type)) {
      const body = [], value = emit.expr(p.e,p.env,body), last = `${path}.last${p.local}`;
      if (p.type === 'AccessName') body.push(p.optional
        ? `if ${value}.tag is .Missing { .None } else { .Some(display(app.heap, ${value})) }`
        : `.Some(display(app.heap, ${value}))`);
      else body.push(`display(app.heap, ${value})`);
      update.push(`let value: ${p.type === 'AccessName' ? 'Option<str>' : 'str'} = ${block(body)}`);
      if (p.type === 'AccessName')
        update.push(`if fresh || value != ${last} { t.access_name(${hole}, value); ${last} = move value }`);
      else if (p.type === 'Field') {
        // onEdit is a proposed complete value. The source is authoritative:
        // acknowledge every edit and explicitly replace rejected same-value edits.
        update.push(`if ${path}.edited${p.node} { t.replace_field(${hole}, ${path}.seen${p.node}, value); ${path}.edited${p.node} = false; ${last} = move value }
          else if fresh || value != ${last} { t.field(${hole}, ${path}.seen${p.node}, value); ${last} = move value }`);
      } else update.push(`text(mut t, ${hole}, mut ${last}, move value, fresh)`);
    }
    if (p.type === 'Show') {
      release.push(`if ${c.path}.id.slot != 0 { ${detach(c)} }`);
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
          `if fallback_${c.id} { t.show(${hole}, 0, clots.Inst {}); ${detach(c)} }`);
        continue;
      }
      // Track condition reads and preserve computation height for held-owner forecasts.
      if (!p.fallback) update.push('listen(mut app.heap)');
      const x = p.fallback ? `flag(fallback_${p.fallback})` : emit.expr(p.test,p.env,update);
      const observer = `${path}.show${c.id}`;
      if (!p.fallback) {
        r.fields.push(`show${c.id}: Observer = Observer {}`);
        update.push(`${observer} = show_observer(mut app.heap, ${observer}, ${path}.floor)`);
      }
      update.push(`if ${p.invert ? '!' : ''}truth(app.heap, ${x}) ${block([`let entering = ${c.path}.id.slot == 0`, `${c.path}.floor = ${p.fallback ? `${path}.floor` : `${observer}.height + 3`}`,
        draw(c),
        `if entering { t.show(${hole}, 1, ${c.path}.id) }`])} else if ${c.path}.id.slot != 0 ` +
        block([`t.show(${hole}, 0, clots.Inst {})`, detach(c)]));
    }
    if (p.type === 'Rows') {
      release.push(`for ${c.indices.at(-1)} in 0..${c.base}.len() { ${detach(c)} }`);
      update.push(...emitRows(p, hole, emit));
    }
  }
  return [`priv struct Region${id} ${block(['id: clots.Inst = clots.Inst {}', 'floor: u64 = 0', ...r.fields])}`,
    `priv fn draw_${id}(mut app: App, mut t: clots.Tape${params(r)}) ${block(update)}`,
    `priv fn release_${id}(mut app: App${params(r)}) ${block([...release,
      ...(r.cells.some(c=>c.e.k==='await' && c.e.stream) ? [`retire_streams(mut app, ${path}.id)`] : []),
      `app.slots.retired.push(${path}.id.slot)`, `${path} = Region${id} {}`])}`].join('\n');
}

function handler({r, env, event, node, eventKind}, index, emit) {
  const lines = [`if n.local != ${node} || !(event.kind is .${eventKind}) { return false }`];
  for (let a = r; a.parent; a = a.parent) {
    lines.push('let .Some(h) = records.instances[owner.slot.to_u64() - 1].range else { return false }');
    if (a.list) lines.push('let .Some(at) = records.rank(h, owner) else { return false }', `let i${a.id} = at.rank`);
    lines.push('owner = h.instance');
  }
  lines.push(`if ${r.path}.id != n.instance { return false }`);
  if (eventKind === 'Field') lines.push(`if event.field_revision <= ${r.path}.seen${node} { return false }`,
    `${r.path}.seen${node} = event.field_revision`, `${r.path}.edited${node} = true`);
  if (eventKind === 'Drop') lines.push('let .Some(payload) = projection.drop_payload(records,event) else { return false }');
  lines.push('begin_change(mut app.heap)');
  emit.invoke(event,env,lines,eventKind);
  return `${index + 1} => ${block(lines)}`;
}

export function generate(plan, options={}) {
  const {templates, sites} = regions(plan), emit = emitter(plan);
  const runtime = ['runtime.blood','effects.blood','styles.blood','questions.blood','changes.blood','latest.blood','values.blood','text.blood','numbers.blood','order.blood', ...(templates.some(r=>r.rowKey) ? ['row_keys.blood'] : [])].map(f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/^namespace clots_app\n/, '')).join('\n');
  const styles = stylePrelude(emit);
  const hasImages=templates.some(r=>r.nodes.some(n=>n.kind==='Image'));
  const assets=hasImages?options.assets:undefined;
  if(hasImages&&!assets?.length)throw Error('image requires image-assets.json with packaged local assets');
  if(hasImages)for(const r of templates)for(const p of r.ports){
    if(p.type==='ImageAsset'&&p.e.k==='lit'&&typeof p.e.v==='string'&&!assets.some(a=>a.key===p.e.v))
      throw Error(`unknown packaged image asset: ${p.e.v}`);
  }
  const modalCatalog=templates.some(r=>r.nodes.some(n=>n.kind==='Dialog')) ? [
    'c.light.push(ui.Style { bg: .Some(ui.Color { r: 0.0, g: 0.0, b: 0.0, a: 0.40 }) })',
    'c.dark.push(ui.Style { bg: .Some(ui.Color { r: 0.0, g: 0.0, b: 0.0, a: 0.50 }) })'
  ] : [];
  const assetCatalog=hasImages?assets.map(({key,bytes})=>
    `c.assets.push(clots.ImageAsset { key: ${quote(key)}, encoded: [${Array.from(bytes).join(',')}] })`):[];
  const assetIndex=hasImages?`priv fn image_asset_index(key: str) -> u32 {
    match key {
        ${assets.map(({key},i)=>`${quote(key)} => ${i+1}u32`).join(',\n        ')},
        _ => 0u32
    }
}
`:'';

  const {hosts, streams, code:hostCode} = hostPrelude(plan,emit,options);
  const hasStreams = streams.length !== 0;
  if(hasImages&&hasStreams)throw Error("packaged static images currently do not support standing streams");
  const streamRuntime = hasStreams ? readFileSync(new URL('stream.blood',import.meta.url),'utf8').replace(/^namespace clots_app\n/, '') : '';
  const worker = hasStreams && options.streamWorker;
  if(options.network && !worker) throw Error('networked host generation requires explicit standing stream worker');
  const mailbox = hosts.length || worker ? mailboxSource({streamWorker:worker,network:options.network}) : '';
  return {hosts, ...(hasImages ? {images:true} : {}), ...(hasStreams ? {streams} : {}), code: `namespace clots_app\n${runtime}${hasStreams ? '\n'+streamRuntime : ''}
${unicodeTables()}
${styles}
${hostCode}
${mailbox}${worker ? "\n"+streamWorkerSource(streams,options) : ""}
pub struct App {
    priv cutoff: Vec<u64> = []
    priv root: Region1 = Region1 {}
    priv effects: Vec<Effect> = []
    priv live: Vec<Effect> = []
    priv due: bool = false
    priv requests: Vec<Request> = []${hasStreams ? `
    priv streams: Vec<Stream> = []
    priv stream_owners: Vec<StreamOwner> = []
    priv stream_cancels: Vec<u64> = []
    priv stream_release_due: bool = false` : ''}
    priv serial: u64 = 0
    priv slots: Slots = Slots {}
    priv heap: Heap = Heap {}
    priv pending: clots.Tape = clots.Tape.new()
    revision: u64 = 0
}
pub fn App.new() -> App { App {} }
pub fn App.more(app: App) -> bool { app.due${hasStreams ? ' || app.stream_release_due' : ''} }
pub fn App.emit(mut app: App, mut t: clots.Tape) -> bool {
    if app.revision == 0 { app.start(mut t); return true }
    if app.pending.sealed_revision() == 0 {${hasStreams ? `
        if app.stream_release_due {
            app.stream_release_due = false
            reconsider_1(mut app)
            publish(mut app.heap)
            render(mut app, mut t)
            return true
        }` : ''}
        if app.due {
            run_effects(mut app, mut t)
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
pub fn app_catalog() -> clots.Catalog ${block(['let c = clots.Catalog {}', ...templates.map(template), ...modalCatalog, ...assetCatalog, 'move c'])}
${assetIndex}${prepareOwners(templates,emit)}
${templates.map(r => questions(r,emit,hasStreams)).join('\n')}
${templates.map(r => emitRegion(r,emit)).join('\n\n')}
${templates.map(r => effectPlan(r,emit)).join('\n')}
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
    t.commit()
    effects_1(mut app)
    keep_jobs(mut app)
    for request in app.requests {
        app.heap.roots.push(request.target.ref_id)
        for arg in request.args { app.heap.roots.push(arg.ref_id) }
        for local in request.saved { app.heap.roots.push(local.ref_id) }
    }${hasStreams ? `
    for stream in app.streams {
        app.heap.roots.push(stream.target.ref_id)
        for arg in stream.args { app.heap.roots.push(arg.ref_id) }
    }` : ''}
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
    match n.binding.site ${block([...sites.map((s,i) => handler(s,i,emit)), '_ => return false'])}
    reconsider_1(mut app)
    publish(mut app.heap)
    render(mut app, mut t)
    true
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
