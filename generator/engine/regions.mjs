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
    return {source, question:e.k === 'await' ? {e,env} : undefined};
  }
  const modules = new Map();
  function module(name) {
    if (!modules.has(name)) {
      const env = new Map();
      modules.set(name, env);
      declare(root, env, plan.modules.get(name).decls, env);
    }
    return modules.get(name);
  }
  function declare(r, outer, decls, env = new Map(outer)) {

    const order = d => plan.order.get(d) ?? 0;
    for (const d of decls.toSorted((a,b) => order(a) - order(b))) {
      if (d.k === 'import') {
        const target = d.resolved && module(d.resolved);
        for (const {name,alias} of d.names) {
          if (d.from === 'clots' && name === 'theme') env.set(alias,{palette:true});
          else if (plan.hosts.get(d)?.has(alias)) env.set(alias,{host:name});
          else if (target?.has(name)) env.set(alias,target.get(name));
        }
      } else if (['component','fn','action'].includes(d.k)) env.set(d.name, {def:d, env});
      else if (d.k === 'source' || d.k === 'eq') {
        need(!d.deferred, `deferred value ${d.name}`);
        env.set(d.name, cell(r, env, d.init ?? d.e, d.k === 'eq', d.key));
      } else need(d.k === 'typedecl', `declaration ${d.k}`);
    }
    return env;
  }
  function walk(r, parent, views, env, stack) {
    const port = (type, node, data) => {
      const local = r.ports.length + 1;
      r.ports.push({type, node, local, env, ...data});
      if (['Disabled','Selected','Checked'].includes(type)) r.fields.push(`last${local}: bool = false`);
      if (type === 'Presentation') r.fields.push(`last${local}: NativeStyle = NativeStyle {}`);
      if (type === 'Text' || type === 'Field') r.fields.push(`last${local}: str = ""`);
    };
    for (const v of views) {
      if (v.k === 'loading' || v.k === 'errored') {
        const sources = [...env.values()].filter(b => b.question).map(b => b.source);
        walk(r,parent,[{k:'mif',c:{k:'status',sources,kind:v.k},t:v.fallback,tDecls:[],f:v.body,fDecls:v.decls}],env,stack);
      } else if (v.k === 'mfor' || v.k === 'mif') {
        const list = v.k === 'mfor';
        const each = list && cell(r, env, v.xs, true);
        const arms = list ? [[v.body,v.decls,false]] : [[v.t,v.tDecls,false],[v.f,v.fDecls,true]];
        for (const [body, decls, invert] of arms) {
          if (!body.length && !decls.length) continue;
          const child = region(r, list), inner = new Map(env);
          if (v.c?.k === 'status') child.nodes[0].kind = 'Boundary';
          if (list) inner.set(v.name, {value:`${child.path}.item`});
          walk(child, 1, body, declare(child, inner, decls), stack);
          port(list ? 'Rows' : 'Show', parent, {child, each, test:v.c, invert, after:r.nodes.length});
        }
      } else if (v.k === 'text' || v.k === 'read') {
        const children = binding(v.e ?? {}, env)?.children;
        if (children) walk(r, parent, children.views, children.env, children.stack);
        else {
          const node = r.nodes.push({parent,kind:'Text'});
          port('Text', node, {parts:[v]});
          const style = r.nodes[parent-1].style;
          if (style) port('Presentation',node,{e:style,typography:true});
        }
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
        const button = v.tag === 'button', field = ['input','textarea'].includes(v.tag);
        const checkbox = field && v.attrs.some(a=>a.name === 'type' && a.e.v === 'checkbox');
        need(field || button || 'section div article p span b em strong main aside h1 h2 nav ul li label form'.split(' ').includes(v.tag), `element ${v.tag}`);
        const composite = button && v.children.some(x=>x.k === 'el');
        const kind = composite ? 'Pressable' : button ? 'Button' : field ? 'Field' : 'Col';
        const style = v.attrs.find(a => a.name === 'style')?.e;
        const node = r.nodes.push({parent,kind,style});
        if (button) {
          function label(children) {
            return children.flatMap(x => {
              if (x.k === 'text' || x.k === 'read') return [x];
              need(x.k === 'el' && !env.has(x.tag), `button label ${x.k}`);
              return label(x.children);
            });
          }
          port('Text', node, {parts:label(v.children)});
          if (composite) walk(r,node,v.children,env,stack);
        } else if (!field) walk(r, node, v.children, env, stack);
        if (field && !checkbox) port('Field',node,{parts:[{e:v.attrs.find(a=>a.name === 'value')?.e ?? {k:'lit',v:''}}]});
        for (const {name,e} of v.attrs) {
          if (name === 'style') port('Presentation',node,{e});
          else if (name === 'disabled' || name === 'checked') port(name === 'checked' ? 'Checked' : 'Disabled',node,{e});
          else if (name === 'aria-pressed') port('Selected',node,{e});
          else if (button && name === 'onClick') port('Bind',node,{site:sites.push({r,env,event:e,node})});
          else need(['class','type','for','id','role','placeholder','value','onInput','onChange','onSubmit'].includes(name)
            || name.startsWith('aria-') || name.startsWith('data-'), `attribute ${name}`);
        }
      }
    }
  }
  const program = plan.modules.get(plan.entry), root = region();
  walk(root, 1, program.view, module(plan.entry), []);
  for (const r of templates) for (const p of r.ports) if (p.child)
    p.before = r.nodes.findIndex((n,i) => i >= p.after && n.parent === p.node) + 1;
  return {templates,sites};
}
