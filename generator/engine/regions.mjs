import {elements} from '../../frontend/reader/elements.ts';
import {binding, need, syntax} from './expressions.mjs';

// One region per lifetime. Components expand in the region that owns them.
export function regions(plan) {
  const templates = [], sites = [];
  let modalCount = 0;
  function region(parent, list = false) {
    const id = templates.length + 1;
    const base = parent ? `${parent.path}.child${id}` : 'app.root';
    const path = list ? `${base}[i${id}]` : base;
    const indices = [...(parent?.indices ?? []), ...(list ? [`i${id}`] : [])];
    const r = {id, path, indices, parent, list, base, nodes: [], ports: [], fields: [], cells: [], effects: [], observers: []};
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
    return {source, projectionKey:key, question:e.k === 'await' ? {e,env} : undefined};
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
          else if (plan.hosts.get(d)?.has(alias)) env.set(alias,{host:name, mode:plan.hosts.get(d).get(alias).mode});
          else if (target?.has(name)) env.set(alias,target.get(name));
        }
      } else if (['component','fn','action'].includes(d.k)) env.set(d.name, {def:d, env});
      else if (d.k === 'source' || d.k === 'eq') {
        need(!d.deferred, `deferred value ${d.name}`);
        // `source x = expr` is writable, but unlike `:=` its derivation
        // runs again when an observed input changes (including a reply).
        env.set(d.name, {...cell(r, env, d.init ?? d.e, d.k === 'eq' || d.question, d.key),
          ...(d.k === 'eq' ? {memoExpr:d.e,memoEnv:env} : {})});
      } else if (d.k === 'effect') {
        const site = r.effects.push(d);
        r.observers.push({d,env,site});
      } else need(d.k === 'typedecl', `unsupported ${syntax(d)} declaration (line ${d.line})`);
    }
    return env;
  }
  function walk(r, parent, views, env, stack) {
    const port = (type, node, data) => {
      const local = r.ports.length + 1;
      r.ports.push({type, node, local, env, ...data});
      if (data.child) r.observers.push({child:data.child});
      if (['Disabled','Checked'].includes(type)) r.fields.push(`last${local}: bool = false`);
      if (type === 'Presentation') r.fields.push(`last${local}: NativeStyle = NativeStyle {}`);
      if (type === 'Field') r.fields.push(`seen${node}: u64 = 0`, `edited${node}: bool = false`);
      if (type === 'AccessName') r.fields.push(`last${local}: Option<str> = .None`);
      if (['Text','Field'].includes(type)) r.fields.push(`last${local}: str = ""`);
      if (type === 'ImageAsset') r.fields.push(`last${local}: u32 = 0`);
      if (type === 'DragPayload') r.fields.push(`last${local}: Vec<u16> = []`);
    };
    for (const v of views) {
      if (v.k === 'loading' || v.k === 'errored') {
        // Evaluate the body first. Only reads reached while drawing it can
        // select this fallback; a nested boundary consumes its own condition.
        const child = region(r), fallback = region(r);
        child.nodes[0].kind = fallback.nodes[0].kind = 'Boundary';
        const error = v.errName && `${fallback.path}.error`;
        if (error) fallback.fields.push('error: Value = Value {}');
        const inner = new Map(env);
        if (v.errName) inner.set(v.errName, {value:error});
        walk(child, 1, v.body, declare(child,env,v.decls), stack);
        walk(fallback, 1, v.fallback, inner, stack);
        const rearm = v.on && cell(r,env,v.on,true);
        if (rearm) {
          child.fields.push('parked: bool = false');
          child.suspendable = true;
        }
        port('Show',parent,{child,boundary:v.k,error,rearm,after:r.nodes.length});
        port('Show',parent,{child:fallback,fallback:child.id,after:r.nodes.length});
      } else if (v.k === 'mfor' || v.k === 'mif') {
        const list = v.k === 'mfor';
        const each = list && cell(r, env, v.xs, true);
        const arms = list ? [[v.body,v.decls,false]] : [[v.t,v.tDecls,false],[v.f,v.fDecls,true]];
        for (const [body, decls, invert] of arms) {
          if (!body.length && !decls.length) continue;
          const child = region(r, list), inner = new Map(env);
          const meaningful = body.filter(v=>v.k !== 'text' || v.s.trim());
          child.modalCandidate = !list && r === root && r.nodes[parent-1].kind === 'Stack'
            && meaningful.length === 1 && meaningful[0].k === 'el' && meaningful[0].tag === 'dialog';
          if (list) {
            // Explicit checked declaration key, including a passed prop that
            // resolves to that declaration; no inference from arbitrary IDs.
            child.rowKey = binding(v.xs,env)?.projectionKey;
            if (child.rowKey) {
              child.fields.push('identity: RowIdentity = RowIdentity {}', 'item_source: Value = Value {}');
              inner.set(v.name, {source:`${child.path}.item_source`, rowItem:true});
            } else inner.set(v.name, {value:`${child.path}.item`});
          }
          walk(child, 1, body, declare(child, inner, decls), stack);
          port(list ? 'Rows' : 'Show', parent, {child, each, test:v.c, invert, after:r.nodes.length});
        }
      } else if (v.k === 'read') {
        const children = binding(v.e,env)?.children;
        need(children, 'native view expression must be component children; use <text value={...}> for text');
        walk(r, parent, children.views, children.env, children.stack);
      } else if (v.k === 'text' && !v.s.trim()) {
        continue;
      } else {
        need(v.k === 'el', `unsupported ${syntax(v)} in native view (line ${v.line})`);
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
        const element = elements.get(v.tag);
        need(element, `unsupported native element ${v.tag}`);
        const attrs = Object.fromEntries(v.attrs.map(a=>[a.name,a.e]));
        if (v.tag === 'dialog') {
          need(r.modalCandidate && parent === 1 && r.nodes.length === 1,
            'dialog requires a sole conditional arm directly in the root stack');
          need(++modalCount === 1, 'only one authored dialog in the root stack is supported');
          // The conditional's actual lifetime root is the barrier. Do not
          // add a Hug wrapper that would shrink its backdrop geometry.
          r.nodes[0] = {parent:0, kind:'Dialog', role:'Dialog'};
          port('AccessName',1,{e:attrs.label});
          port('Bind',1,{site:sites.push({r,env,event:attrs.onDismiss,node:1,eventKind:'Shortcut'})});
          walk(r,1,v.children,env,stack);
          continue;
        }
        if (v.tag === 'stack') {
          need(r === root && parent === 1 && r.nodes.length === 1, 'stack requires the sole root layout');
          // This initial native layer is a full viewport, not an arbitrary
          // CSS positioning or scrolling surface. The optional spelling
          // of fill dimensions is checked, not projected as other styles.
          need(!attrs.style || (attrs.style.k === 'rec' && attrs.style.fields.length === 2
            && ['w','h'].every(key=>attrs.style.fields.some(f=>f.key===key && f.v.k==='lit' && f.v.v==='fill'))),
            'stack style requires literal fill width and height');
          const node = r.nodes.push({parent,kind:'Stack',role:'Group'});
          walk(r,node,v.children,env,stack);
          continue;
        }
        const node = r.nodes.push({parent, kind:element.kind, role:element.role,
          multiline:v.tag === 'field' && attrs.multiline?.v === true});
        if (attrs.style) port('Presentation',node,{e:attrs.style});
        if (attrs.disabled) port('Disabled',node,{e:attrs.disabled});
        if (v.tag === 'box') {
          if (attrs.label) port('AccessName',node,{e:attrs.label,optional:true});
          walk(r,node,v.children,env,stack);
        } else if (v.tag === 'text') {
          port('Text',node,{e:attrs.value});
        } else if (v.tag === 'image') {
          port('AccessName',node,{e:attrs.label});
          port('ImageAsset',node,{e:attrs.source});
        } else if (v.tag === 'dragHandle') {
          port('Text',node,{e:attrs.label});
          port('DragPayload',node,{e:attrs.payload});
        } else {
          const eventKind = v.tag === 'dropTarget' ? 'Drop' : v.tag === 'button' ? 'Activate' : v.tag === 'field' ? 'Field' : 'Checked';
          const event = attrs[{Activate:'onActivate',Field:'onEdit',Checked:'onToggle',Drop:'onDrop'}[eventKind]];
          if (v.tag === 'button' || v.tag === 'dropTarget') port('Text',node,{e:attrs.label});
          else port('AccessName',node,{e:attrs.label});
          if (v.tag === 'field') port('Field',node,{e:attrs.value});
          if (v.tag === 'toggle') port('Checked',node,{e:attrs.checked});
          port('Bind',node,{site:sites.push({r,env,event,node,eventKind})});
        }
      }
    }
  }
  const program = plan.modules.get(plan.entry), root = region();
  walk(root, 1, program.view, module(plan.entry), []);
  if (root.nodes.some(n=>n.kind==='Stack')) need(root.nodes.filter(n=>n.parent===1).length===1
    && !root.ports.some(p=>p.node===1 && p.child), 'stack requires the sole root layout');
  for (const r of templates) for (const p of r.ports) if (p.child)
    p.before = r.nodes.findIndex((n,i) => i >= p.after && n.parent === p.node) + 1;
  // A lifetime wrapper is not an authored layout box. Pass through the
  // fill requirement of its top-level children (including nested shows).
  for (const r of templates.toReversed()) {
    // An explicit Dialog replaced the anonymous lifetime root. Preserve
    // its full viewport, centered alignment and native backdrop token.
    if (!r.parent || r.list || r.nodes[0].kind === 'Dialog') continue;
    const heights = r.ports.filter(p => p.type === 'Presentation' && r.nodes[p.node-1].parent === 1)
      .map(p => `${r.path}.last${p.local}.box.h is .Fill`);
    for (const p of r.ports) if (p.type === 'Show' && p.node === 1 && p.child.wrapper)
      heights.push(`${p.child.path}.last${p.child.wrapper}.box.h is .Fill`);
    if (!heights.length) continue;
    const local = r.ports.length + 1;
    r.wrapper = local;
    r.ports.push({type:'Presentation',node:1,local,heights});
    r.fields.push(`last${local}: NativeStyle = NativeStyle {}`);
  }
  return {templates,sites};
}
