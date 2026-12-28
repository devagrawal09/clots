import {binding, need} from './expressions.mjs';

// One region per lifetime. Components expand in the region that owns them.
export function regions(plan) {
  const templates = [], sites = [];
  function region(parent, list = false) {
    const id = templates.length + 1;
    const base = parent ? `${parent.path}.child${id}` : 'app.root';
    const path = list ? `${base}[i${id}]` : base;
    const indices = [...(parent?.indices ?? []), ...(list ? [`i${id}`] : [])];
    const r = {id, path, indices, parent, list, base, nodes: [], ports: [], fields: [], cells: []};
    templates.push(r);
    if (parent) parent.fields.push(`child${id}: ${list ? `Vec<Region${id}> = []` : `Region${id} = Region${id} {}`}`);
    if (list) r.fields.push('item: Value = Value {}');
    r.nodes.push({parent:0, kind:'Col'});
    return r;
  }
  function cell(r, env, e, memo, key) {
    const id = r.cells.length + 1, source = `${r.path}.s${id}`;
    r.cells.push({id, source, env, e, memo, key});
    r.fields.push(`s${id}: Value = Value {}`);
    if (memo) r.fields.push(`reads${id}: Vec<Read> = []`);
    return {source};
  }
  function declare(r, outer, decls) {
    const env = new Map(outer);
    const order = d => plan.order.get(d) ?? 0;
    for (const d of decls.toSorted((a,b) => order(a) - order(b))) {
      if (['component','fn','action'].includes(d.k)) env.set(d.name, {def:d, env});
      else if (d.k === 'source' || d.k === 'eq') {
        need(!d.question && !d.deferred, `standing or deferred value ${d.name}`);
        env.set(d.name, cell(r, env, d.init ?? d.e, d.k === 'eq', d.key));
      } else need(d.k === 'typedecl', `declaration ${d.k}`);
    }
    return env;
  }
  function walk(r, parent, views, env, stack) {
    const port = (type, node, data) => {
      const local = r.ports.length + 1;
      r.ports.push({type, node, local, env, ...data});
      if (type === 'Text') r.fields.push(`last${local}: str = ""`);
    };
    for (const v of views) {
      if (v.k === 'mfor' || v.k === 'mif') {
        const list = v.k === 'mfor';
        const each = list && cell(r, env, v.xs, true);
        const arms = list ? [[v.body,v.decls,false]] : [[v.t,v.tDecls,false],[v.f,v.fDecls,true]];
        for (const [body, decls, invert] of arms) {
          if (!body.length && !decls.length) continue;
          const child = region(r, list), inner = new Map(env);
          if (list) inner.set(v.name, {value:`${child.path}.item`});
          walk(child, 1, body, declare(child, inner, decls), stack);
          port(list ? 'Rows' : 'Show', parent, {child, each, test:v.c, invert, after:r.nodes.length});
        }
      } else if (v.k === 'text' || v.k === 'read') {
        const children = binding(v.e ?? {}, env)?.children;
        if (children) walk(r, parent, children.views, children.env, children.stack);
        else port('Text', r.nodes.push({parent,kind:'Text'}), {parts:[v]});
      } else {
        need(v.k === 'el', `view ${v.k}`);
        if (!v.tag) { walk(r, parent, v.children, env, stack); continue; }
        const component = env.get(v.tag);
        if (component?.def?.k === 'component') {
          const {def} = component;
          need(!stack.includes(def), `recursive-component ${def.name}`);
          const props = new Map();
          for (const {name,e} of v.attrs) props.set(name, binding(e,env) ?? {expr:e,env});
          props.set('children', {children:{views:v.children,env,stack}});
          const inner = new Map(component.env).set(def.props, {props});
          walk(r, parent, def.view, declare(r,inner,def.decls), [...stack,def]);
          continue;
        }
        const button = v.tag === 'button';
        need(button || 'section div article p span b em strong main aside h1 h2 nav ul li label form'.split(' ').includes(v.tag), `element ${v.tag}`);
        const node = r.nodes.push({parent,kind:button ? 'Button' : 'Col'});
        if (button) {
          need(v.children.every(x => ['text','read'].includes(x.k)), 'button with nested markup');
          port('Text', node, {parts:v.children});
        } else walk(r, node, v.children, env, stack);
        for (const {name,e} of v.attrs) {
          need(button && name === 'onClick', `attribute ${name}`);
          port('Bind',node,{site:sites.push({r,env,event:e,node})});
        }
      }
    }
  }
  const program = plan.modules.get(plan.entry), root = region();
  walk(root, 1, program.view, declare(root,new Map(),program.decls), []);
  for (const r of templates) for (const p of r.ports) if (p.child)
    p.before = r.nodes.findIndex((n,i) => i >= p.after && n.parent === p.node) + 1;
  return {templates,sites};
}
