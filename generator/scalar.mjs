import {readFileSync} from 'node:fs';
import {lower, Unsupported} from './core/lower.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const appSource = read('scalar-app.blood');
const graph = read('core/scalar-graph.blood');
const groups = new Set(['main', 'section', 'article', 'aside', 'header', 'footer', 'div', 'nav', 'p']);
const labels = new Set(['span', 'b', 'strong', 'i', 'em', 's', 'small', 'code', 'mark', 'del', 'ins',
  'label', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const indent = s => s.split('\n').map(line => '    ' + line).join('\n');
const body = lines => `{\n${indent(lines.join('\n'))}\n}`;
const when = (test, lines) => `if ${test} ${body(lines)}`;
const styledRoles = new Set(['Button', 'Label', 'Group', 'Heading']);
const defaultLeaf = {Button: {h: 32, token: 2}, Text: {h: 24, token: 1}, Col: {token: 0}};
const f32 = n => /[.e]/.test(String(n)) ? String(n) : `${n}.0`;

function presentation(sheet, need) {
  const roles = new Map();
  if (sheet === undefined) return {roles, font: 13};
  function shape(value, keys, path) {
    need(value && typeof value === 'object' && !Array.isArray(value), `expected ${path} object`);
    for (const key of Object.keys(value)) need(keys.includes(key), `unsupported ${path}.${key}`);
    for (const key of keys) need(Object.hasOwn(value, key), `missing ${path}.${key}`);
  }
  function points(value, path) {
    const rounded = Number.isFinite(value) ? Math.fround(value) : NaN;
    need(Number.isFinite(rounded) && rounded > 0, `${path} must be positive finite f32 points`);
    return rounded;
  }
  shape(sheet, ['version', 'roles', 'font'], 'sheet');
  need(sheet.version === 1, `sheet version ${sheet.version} (expected 1)`);
  need(sheet.roles && typeof sheet.roles === 'object' && !Array.isArray(sheet.roles), 'expected sheet.roles object');
  shape(sheet.font, ['size'], 'sheet.font');
  const font = points(sheet.font.size, 'sheet.font.size');
  for (const [role, rule] of Object.entries(sheet.roles)) {
    const path = `sheet.roles.${role}`;
    need(styledRoles.has(role), `unsupported sheet role ${role}`);
    shape(rule, ['h', 'token'], path);
    // 0 is the renderer default; 1 and 2 are the generated ink and surface.
    need(Number.isInteger(rule.token) && rule.token >= 0 && rule.token <= 2, `${path}.token must be 0, 1, or 2`);
    roles.set(role, {h: points(rule.h, `${path}.h`), token: rule.token});
  }
  return {roles, font};
}

// RX plans are not always typed (a write may change a signal's value tag).
// Compute the monotone set of possible tags before accepting integer-only
// ops or text, rather than leave type failures to the native graph.
function checkTags(plan, writes, values, regions, need) {
  const num = 1, string = 2, flag = 4;
  const slots = new Map();
  function tags(e, local = 0, checked = false) {
    const sub = x => tags(x, local, checked);
    switch (e?.op) {
      case 'literal': return typeof e.value === 'number' ? num : typeof e.value === 'string' ? string : flag;
      case 'read': return slots.get(e.source) ?? 0;
      case 'local': return local;
      case 'not': sub(e.value); return flag;
      case 'cond': sub(e.test); return sub(e.then) | sub(e.else);
      case 'add': {
        const l = sub(e.left), r = sub(e.right);
        if (checked) need(!((l | r) & flag), 'boolean in integer addition or text concatenation');
        return ((l | r) & string) | (l & r & num);
      }
      case 'lt': case 'le': case 'gt': case 'ge': {
        const l = sub(e.left), r = sub(e.right);
        if (checked) need(!((l | r) & ~num), 'non-integer comparison');
        return flag;
      }
      case 'eq': case 'ne': sub(e.left); sub(e.right); return flag;
      case 'and': case 'or': return sub(e.left) | sub(e.right);
      // Shared expression lowering reports the unsupported operation.
      default: return 0;
    }
  }
  let changed;
  function add(name, t) {
    const before = slots.get(name) ?? 0;
    if ((before | t) !== before) {
      slots.set(name, before | t);
      changed = true;
    }
  }
  do {
    changed = false;
    for (const s of plan.sources) add(s.name, tags(s.seed));
    for (const m of plan.memos) add(m.name, tags(m.value));
    for (const w of writes) add(w.source, tags(w.value));
    for (const a of plan.actions) {
      const [guess, attempt] = a.steps;
      add(guess.source, tags(guess.updater?.body ?? guess.value, slots.get(guess.source)));
      add(attempt.body[1].source, num);
    }
  } while (changed);
  for (const s of plan.sources) tags(s.seed, 0, true);
  for (const m of plan.memos) tags(m.value, 0, true);
  for (const w of writes) tags(w.value, 0, true);
  for (const a of plan.actions) {
    const [guess] = a.steps;
    tags(guess.updater?.body ?? guess.value, slots.get(guess.source), true);
  }
  for (const parts of values) for (const p of parts) {
    if ('expr' in p) need(!(tags(p.expr, 0, true) & flag), 'boolean in text rendering');
  }
  for (const r of regions) tags(r.when, 0, true);
}

export function generateScalar(plan, options = {}) {
  const need = (ok, reason) => { if (!ok) throw new Unsupported(`clots: ${reason}`); };
  for (const name of Object.keys(options)) need(['wrapping', 'features', 'sheet'].includes(name), `unsupported option ${name}`);
  const {wrapping = false, features = [], sheet} = options;
  need(typeof wrapping === 'boolean', 'wrapping must be a boolean');
  need(Array.isArray(features) && features.length === 0, `unsupported feature ${features?.[0] ?? features}`);
  need(plan && typeof plan === 'object', 'expected a plan');

  // Name unsupported operators before a consequence (e.g. eval's host
  // signature or the store backing a For). Do not project a subset of a plan.
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (value.kind === 'for') need(false, 'For (lists are not a scalar target)');
    if (value.kind === 'eval' || value.op === 'eval') need(false, 'eval');
    for (const child of Object.values(value)) visit(child);
  }
  visit(plan);
  need(Array.isArray(plan.sources), 'expected sources array');
  for (const source of plan.sources) need(source?.kind !== 'store', `store ${source?.name}`);
  need(plan.version === 2, `plan version ${plan.version} (expected scalar v2)`);
  const style = presentation(sheet, need);

  return lower(plan, {scalar: ctx => assemble(plan, ctx, need, wrapping, style)});
}

function assemble(plan, ctx, need, wrapping, style) {
  const {init, computes, handlers, starts, resumes, async, expr, handler, str} = ctx;
  const templates = [], sites = [], regions = [], values = [], writes = [];
  function shape(obj, fields, where) {
    need(obj && typeof obj === 'object' && !Array.isArray(obj), `expected ${where}`);
    for (const key of Object.keys(obj)) need(fields.includes(key), `unsupported ${where}.${key}`);
    for (const key of fields) need(Object.hasOwn(obj, key), `missing ${where}.${key}`);
  }
  function list(xs, where) {
    need(Array.isArray(xs), `expected ${where} array`);
    return xs;
  }
  function template(content, ancestors, root = false) {
    if (!content.length && !root) return null;
    const t = {id: templates.length + 1, nodes: [], ports: []};
    templates.push(t);
    const port = (node, type, extra) => {
      const p = {local: t.ports.length + 1, node: node.local, type, ...extra};
      t.ports.push(p);
      return p;
    };
    const node = (parent, name, kind, role, data = {}) => {
      const n = {local: t.nodes.length + 1, parent, name, kind, role, ...data};
      t.nodes.push(n);
      return n;
    };
    function putText(n, children) {
      const parts = children.map(c => {
        shape(c, ['kind', 'value'], 'text');
        if (c.value?.op === 'literal') {
          shape(c.value, ['op','value'], 'literal text');
          need(typeof c.value.value === 'string' || Number.isSafeInteger(c.value.value),
            'text literal must be a string or safe integer');
          return {literal: String(c.value.value)};
        }
        return {expr: c.value};
      });
      if (parts.every(p => 'literal' in p)) {
        n.label = parts.map(p => p.literal).join('');
      } else {
        port(n, 'Text', {cache: values.length, parts});
        values.push(parts);
      }
    }
    function tree(v, parent, path, parents) {
      if (v?.kind === 'text') {
        putText(node(parent, path, 'Text', 'Label'), [v]);
        return;
      }
      if (v?.kind === 'show') {
        shape(v, ['kind','when','children','fallback'], 'Show');
        const region = {id: regions.length, when: v.when};
        regions.push(region);
        // One transparent layout group per region: two adjacent Shows can
        // switch independently without sharing a permanent sibling anchor.
        const anchor = node(parent, path, 'Col', null);
        port(anchor, 'Show', {region});
        region.yes = template(list(v.children, 'Show children'), parents);
        region.no = template(list(v.fallback, 'Show fallback'), parents);
        return;
      }
      need(v?.kind === 'element', `view ${v?.kind}`);
      shape(v, ['kind','tag','events','children'], `<${v.tag}>`);
      const {tag} = v;
      need(groups.has(tag) || labels.has(tag) || tag === 'button', `element <${tag}>`);
      const children = list(v.children, `<${tag}> children`);
      const events = list(v.events, `<${tag}> events`);
      const pureText = children.every(c => c?.kind === 'text');
      need(tag !== 'button' || pureText, 'button children other than text');
      need(tag !== 'button' || events.length === 1, 'button without onClick');
      const control = handler(events);
      const kind = tag === 'button' ? 'Button' : pureText && labels.has(tag) ? 'Text' : 'Col';
      const role = control ? 'Button' : /^h[1-6]$/.test(tag) ? 'Heading' : kind === 'Text' ? 'Label' : 'Group';
      const n = node(parent, path, kind, role, {control});
      let next = parents;
      if (control) {
        writes.push(...events[0].steps.filter(step => step.op === 'write'));
        port(n, 'Bind', {site: control});
        sites.push({id: control, template: t.id, local: n.local, path: [control, ...parents]});
        next = [control, ...parents];
      }
      if (pureText && kind !== 'Col') putText(n, children);
      else children.forEach((c, i) => tree(c, n.local, `${c?.tag ?? c?.kind ?? 'unknown'}-${i + 1}`, next));
    }
    const roots = content.map((_, i) => content.length === 1 ? '' : `part-${i + 1}`);
    content.forEach((v, i) => tree(v, 0, roots[i], ancestors));
    return t;
  }
  const markup = list(plan.markup, 'markup');
  need(markup.length === 1 && markup[0]?.kind === 'element', 'expected one root element');
  template(markup, [], true);
  // Only the scalar optimistic protocol is carried over. A mixture of
  // pending actions and ordinary events can depend on live view effects
  // during probing; this target projects views after the graph commits.
  need(!async || !writes.length, 'ordinary writes mixed with optimistic actions');
  need(!async || plan.actions.length === 1, 'multiple optimistic actions');
  need(async || plan.hosts.length === 0, 'host without a supported action');
  need(async || !plan.sources.some(s => s.kind === 'optimistic'), 'optimistic source without an action');
  checkTags(plan, writes, values, regions, need);

  function dispatch(arms, fallback) {
    return body([...arms.map((arm, i) => `${i + 1} => ${arm},`), `_ => ${fallback}`]);
  }
  const proofs = [];
  const catalog = [false, true].flatMap(wrap => templates.map(t => {
    const lines = ['let t = clots.Template {}'];
    // Even a literal label depends on theme paint and text metrics.
    for (const n of t.nodes) {
      const rule = style.roles.get(n.role);
      const {h, token} = rule ?? defaultLeaf[n.kind];
      const fixedY = h !== undefined && !wrap;
      const minimum = wrap && (rule || n.kind === 'Button') ? `, min_h: ${f32(h)}` : '';
      const box = h === undefined ? 'ui.Box {}'
        : `ui.Box { h: ${fixedY ? `.Fixed(${f32(h)})` : '.Hug'}${minimum} }`;
      const kind = n.kind === 'Col' ? '.Col { align: .Start }' : `.${n.kind}`;
      const role = n.role ? `.Some(.${n.role})` : '.None';
      const action = n.control ? '.Press' : '.Scope';
      proofs.push({template: t.id + (wrap ? templates.length : 0), local: n.local, name: n.name,
        fixedX: false, fixedY, staticSubtree: false, layoutBoundary: false});
      lines.push(`let name = scalar_literal(mut t, ${str(n.name)})`,
        `let label = scalar_literal(mut t, ${str(n.label ?? '')})`,
        `t.nodes.push(clots.Spec { parent_local: ${n.parent}, name, label, kind: ${kind}, box: ${box}, style_token: ${token}, role: ${role}, action: ${action}, fixed_y: ${fixedY} })`);
    }
    for (const p of t.ports) {
      lines.push(`t.holes.push(clots.HoleSpec { node: ${p.node}, port: .${p.type}, extra_dirty: 0 })`);
    }
    return body([...lines, 'c.templates.push(move t)']);
  }));
  const code = [
    'namespace clots_app',
    `const WRAP: bool = ${wrapping}`,
    `const SCALAR_TEMPLATES: u32 = ${templates.length}`,
    `const SCALAR_REGIONS: u64 = ${regions.length}`,
    `const SCALAR_TEXTS: u64 = ${values.length}`,
    `const SCALAR_FONT_SIZE: f32 = ${f32(style.font)}`,
    `const SCALAR_HOST: str = ${str(plan.hosts[0]?.name ?? '')}`,
    graph,
    `priv fn compute(mut g: Graph, id: u64, code: u64, input: u64) -> Value {
    match code ${dispatch(computes, '{ assert false; Value.Empty }')}
}`,
    `priv fn handle(mut g: Graph, code: u64) { match code ${dispatch(handlers, '{ assert false }')} }`,
    `priv fn start_action(mut g: Graph, code: u64) { match code ${dispatch(starts, '{ assert false }')} }`,
    `priv fn resume_action(mut g: Graph, f: Flight, reply: Option<Value>) { match f.resume ${dispatch(resumes, '{ assert false }')} }`,
    `priv fn scalar_init() -> Graph ${body(['let g = Graph {}', ...init, 'move g'])}`,
    `pub fn app_catalog() -> clots.Catalog ${body([
      'let c = clots.Catalog { light: scalar_styles(ui.Theme.light(), SCALAR_FONT_SIZE), dark: scalar_styles(ui.Theme.dark(), SCALAR_FONT_SIZE) }',
      ...catalog.map(c => `if true ${c}`), 'move c',
    ])}`,
  ];
  for (const t of templates) {
    const idx = t.id - 1;
    const draw = [
      `let mounting = s.live[${idx}].slot == 0`,
      when('mounting', [
        `s.live[${idx}] = scalar_alloc(mut s)`,
        `let id = s.live[${idx}]`,
        `t.mount(id, ${t.id} + (if s.wrapping { SCALAR_TEMPLATES } else { 0u32 }), id.slot.to_u64(), key)`,
      ]),
      `let id = s.live[${idx}]`,
    ];
    const clear = [];
    for (const p of t.ports) {
      const hole = `scalar_hole(id, ${p.local})`;
      if (p.type === 'Bind') {
        draw.push(when('mounting', [`t.bind(${hole}, ${p.site}, 0)`]));
      } else if (p.type === 'Text') {
        const xs = p.parts.map(part => 'literal' in part ? str(part.literal) : `text(${expr(part.expr, draw, '0')})`);
        const text = xs.length === 1 ? xs[0] : `"${xs.map(x => '${' + x + '}').join('')}"`;
        const cached = `s.texts[${p.cache}]`;
        draw.push(`let label${p.local} = ${text}`, when(`mounting || ${cached} != label${p.local}`, [
          `t.text(${hole}, label${p.local})`, `${cached} = move label${p.local}`,
        ]));
        clear.push(`${cached} = ""`);
      } else {
        const {id: r, when: test, yes, no} = p.region;
        const choice = `s.arms[${r}]`;
        const condition = expr(test, draw, '0');
        const chosen = `arm${r}`;
        const changed = `changed${r}`;
        const arms = [yes, no].map((a, i) => body(a ? [
          `draw_${a.id}(mut g, mut s, mut t, key.child(${str(`show-${r + 1}-${i + 1}`)}))`,
        ] : ['clots.Inst {}']));
        const retire = [yes, no].map((a, i) => a && when(`${choice} == ${i + 1}`, [`clear_${a.id}(mut s)`])).filter(Boolean);
        const conditional = `if ${chosen} == 1 ${arms[0]} else ${arms[1]}`;
        draw.push(`let ${chosen}: u32 = if truth(${condition}) { 1 } else { 2 }`,
          `let ${changed} = ${choice} != ${chosen}`, `let child${r} = ${conditional}`,
          when(changed, [`t.show(${hole}, ${chosen}, child${r})`, ...retire, `${choice} = ${chosen}`]));
        clear.push(...retire, `${choice} = 0`);
      }
    }
    code.push(`priv fn draw_${t.id}(mut g: Graph, mut s: ScalarState, mut t: clots.Tape, key: ui.Id) -> clots.Inst ${body([...draw, 'id'])}`);
    if (t.id !== 1) code.push(`priv fn clear_${t.id}(mut s: ScalarState) ${body([
      ...clear, `let old = s.live[${idx}]`, 's.free.push(old.slot)', `s.live[${idx}] = clots.Inst {}`,
    ])}`);
  }
  code.push(`priv fn scalar_dispatch(mut g: Graph, s: ScalarState, b: clots.Binding, local: u32) -> bool {
    match b.site ${dispatch(sites.map(site => body([
      `if s.live[${site.template - 1}] != b.instance || local != ${site.local} { return false }`,
      ...site.path.map(parent => `handle(mut g, ${parent})`),
      async ? 'finish_dispatch(mut g)' : 'flush(mut g)', 'true',
    ])), 'false')}
}`);
  code.push(`priv fn scalar_host(name: str) -> Option<u64> {
${plan.hosts.map((h, i) => `    if name == ${str(h.name)} { return .Some(${i}) }`).join('\n')}
    .None
}`, appSource);
  return {code: code.join('\n\n'), proofs};
}
