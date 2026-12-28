// Expand lexical names to typed locations, not strings of RX or copied plan subtrees.
import {validatePlan} from '../plan-check.mjs';
import {quote} from '../plain-expr.mjs';

export class Unsupported extends Error { name = 'Unsupported'; }
export function need(ok, what) {
  if (!ok) throw new Unsupported(`clots: engine spike: ${what}`);
}

export function expression(e, env) {
  const sub = x => expression(x, env);
  function value(type, code, ...args) {
    return {type, code, reads: new Set(args.flatMap(a => [...a.reads]))};
  }
  switch (e.op) {
    case 'literal':
      if (typeof e.value === 'boolean') return value('bool', String(e.value));
      need(typeof e.value === 'string' && e.value.isWellFormed(), 'expected Unicode text or boolean');
      return value('str', quote(e.value));
    case 'array': {
      const items = e.items.map(sub);
      need(items.every(i => i.type === 'str'), 'expected string list');
      return value('Vec<str>', `[${items.map(i => i.code).join(', ')}]`, ...items);
    }
    case 'local': case 'prop': case 'read': {
      const name = e.name ?? e.source;
      const x = env[e.op].get(name);
      need(x, `missing ${e.op} ${name}`);
      return x;
    }
    case 'not': {
      const x = sub(e.value);
      need(x.type === 'bool', 'not requires boolean');
      return value('bool', `!(${x.code})`, x);
    }
    case 'cond': {
      const test = sub(e.test), a = sub(e.then), b = sub(e.else);
      need(test.type === 'bool' && a.type === b.type, 'conditional types');
      return value(a.type, `(if ${test.code} { ${own(a)} } else { ${own(b)} })`, test, a, b);
    }
    default: need(false, `expression ${e.op}`);
  }
}
export const own = x => x.type === 'bool' ? x.code : `(${x.code}).clone()`;

export function regions(plan) {
  validatePlan(plan);
  need(!plan.hosts.length && !plan.bindings && !plan.value, 'host or evaluated plan');
  const definitions = new Map(plan.components?.map(c => [c.name, c]));
  const templates = [], sites = [], sources = [];
  function region(parent, list = false) {
    const id = templates.length + 1;
    const base = parent ? `${parent.path}.child${id}` : 'app.root';
    const path = list ? `${base}[i${id}]` : base;
    const indices = [...(parent?.indices ?? []), ...(list ? [`i${id}`] : [])];
    const r = {id, path, indices, parent, list, base, nodes: [], ports: [], fields: [], reads: new Set()};
    templates.push(r);
    if (parent) parent.fields.push(`child${id}: ${list ? `Vec<Region${id}> = []` : `Region${id} = Region${id} {}`}`);
    if (list) r.fields.push('item: str = ""');
    return r;
  }
  function component(r, parent, def, props, stack) {
    need(def && !stack.includes(def), 'unknown or recursive component');
    need(!def.memos.length && !def.actions.length, 'memos or actions');
    const env = {prop: props, read: new Map(), local: new Map(), stack: [...stack, def]};
    for (const s of def.sources) {
      need(s.kind !== 'optimistic' && ['array', 'literal'].includes(s.seed.op), `seed ${s.name}`);
      const x = expression(s.seed, env), field = `s${sources.length + 1}`;
      need(!x.reads.size, 'nonconstant seed');
      const loc = {type: x.type, code: `${r.path}.${field}`, field, owner: r, reads: new Set([field])};
      sources.push(loc);
      r.fields.push(`${field}: ${x.type} = ${x.code}`);
      env.read.set(s.name, loc);
    }
    walk(r, parent, def.markup, env);
  }
  function walk(r, parent, views, env) {
    for (const v of views) {
      function port(type, node, data) {
        const local = r.ports.length + 1;
        r.ports.push({type, node, local, ...data});
        for (const d of data.value?.reads ?? []) r.reads.add(d);
        return local;
      }
      if (v.kind === 'component') {
        need(!v.children, 'component children');
        const props = new Map(v.props.map(p => {
          need(p.value, `callback prop ${p.name}`);
          return [p.name, expression(p.value, env)];
        }));
        component(r, parent, definitions.get(v.name), props, env.stack);
      } else if (v.kind === 'for' || v.kind === 'show') {
        const list = v.kind === 'for';
        need(parent && !v.fallback?.length, `${v.kind} needs a container and no fallback`);
        const value = expression(v.each ?? v.when, env);
        need(value.type === (list ? 'Vec<str>' : 'bool'), `${v.kind} operand`);
        const child = region(r, list);
        const inner = {...env, local: new Map(env.local)};
        if (list) inner.local.set(v.item, {type: 'str', code: `${child.path}.item`, reads: new Set()});
        walk(child, 0, v.children, inner);
        port(list ? 'Rows' : 'Show', parent, {child, value, after: r.nodes.length});
        for (const d of child.reads) r.reads.add(d);
      } else {
        need(v.kind === 'element' && !v.attrs, `view ${v.tag ?? v.kind} or attributes`);
        const kind = {section: 'Col', div: 'Col', span: 'Text', button: 'Button'}[v.tag];
        need(typeof kind === 'string', `element ${v.tag}`);
        const node = r.nodes.push({parent, kind});
        if (kind === 'Col') walk(r, node, v.children, env);
        else {
          need(v.children.length === 1 && v.children[0].kind === 'text', `${v.tag} needs one text child`);
          const value = expression(v.children[0].value, env);
          need(value.type === 'str', 'expected text');
          const local = port('Text', node, {value});
          r.fields.push(`last${local}: str = ""`);
        }
        if (v.events.length) {
          const [event] = v.events;
          need(kind === 'Button' && v.events.length === 1 && event.name === 'onClick' && !event.param, 'expected button click');
          const site = sites.push({r, env, steps: event.steps, node});
          port('Bind', node, {site});
        }
      }
    }
  }
  component(region(), 0, plan, new Map(), []);
  for (const r of templates) {
    need(r.nodes.filter(n => !n.parent).length === 1, `region ${r.id} needs one root`);
    for (const p of r.ports) if (p.child) {
      p.before = r.nodes.findIndex((n, i) => i >= p.after && n.parent === p.node) + 1;
    }
  }
  return {templates, sites, sources};
}
