import {attributeKeywords, elements} from '../../frontend/reader/elements.ts';
import {binding, need} from './expressions.mjs';
import {domPropPlan} from './dom-props.mjs';
import {authoredRole} from './ax-roles.mjs';

function buttonTypes(e, env, seen = new Set()) {
  if (e.k === 'lit') return [typeof e.v === 'string' ? e.v.toLowerCase() : undefined];
  if (seen.has(e)) return attributeKeywords.get(e);
  const next = new Set(seen).add(e);
  const bound = binding(e, env);
  if (bound?.expr) return buttonTypes(bound.expr, bound.env, next) ?? attributeKeywords.get(e);
  if (bound?.memoExpr) {
    const types = buttonTypes(bound.memoExpr, bound.memoEnv, next);
    if (types) return types;
  }
  if (bound?.keywords) return bound.keywords;
  if (e.k === 'if') {
    if (e.c.k === 'lit') return buttonTypes(e.c.v ? e.t : e.f, env, next);
    const yes = buttonTypes(e.t, env, next), no = buttonTypes(e.f, env, next);
    if (yes && no) return [...new Set([...yes, ...no])];
  }
  return attributeKeywords.get(e);
}

// One region per lifetime. Components expand in the region that owns them.
export function regions(plan) {
  const templates = [], sites = [];
  const dom = domPropPlan(plan);
  function region(parent, list = false) {
    const id = templates.length + 1;
    const base = parent ? `${parent.path}.child${id}` : 'app.root';
    const path = list ? `${base}[i${id}]` : base;
    const indices = [...(parent?.indices ?? []), ...(list ? [`i${id}`] : [])];
    const r = {id, path, indices, parent, list, base, nodes: [], ports: [], legendSteps: [], fields: [], cells: [], effects: [], access: [], observers: [], domGroups: []};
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
        // `source x = expr` is writable, but unlike `:=` its derivation
        // runs again when an observed input changes (including a reply).
        env.set(d.name, {...cell(r, env, d.init ?? d.e, d.k === 'eq' || d.question, d.key),
          keywords:attributeKeywords.get(d),
          ...(d.k === 'eq' ? {memoExpr:d.e,memoEnv:env} : {})});
      } else if (d.k === 'effect') r.observers.push({d,env,site:r.effects.push(d)});
      else need(d.k === 'typedecl', `declaration ${d.k}`);
    }
    return env;
  }
  function walk(r, parent, views, env, stack, gates = [], insideForm = false, domGroups = new Map()) {
    const port = (type, node, data) => {
      const local = r.ports.length + 1;
      r.ports.push({type, node, local, env, ...data});
      if (data.child) { r.access.push({child:data.child}); r.observers.push({child:data.child}); }
      if (type === 'Text' && r.nodes[node-1].kind !== 'Pressable') r.access.push({text:local});
      if (['Disabled','Selected','Checked','Submit','AxHidden'].includes(type)) r.fields.push(`last${local}: bool = false`);
      if (type === 'Presentation') r.fields.push(`last${local}: NativeStyle = NativeStyle {}`);
      if (type === 'Field') r.fields.push(`seen${node}: u64 = 0`, `edit${node}: Option<str> = .None`);
      if (type === 'Field' && data.childDefault) r.fields.push(`dirty${node}: bool = false`);
      if (type === 'Checked') r.fields.push(`edit${node}: Option<bool> = .None`);
      if (type === 'Text' || type === 'Field') r.fields.push(`last${local}: str = ""`);
    };
    // Keep adjacent text and expression runs on one native line. Plain inline
    // descendants participate in prose; styled boxes keep independent layout.
    const plain = v => v.k === 'text' || (v.k === 'read' && !binding(v.e,env)?.children);
    const inline = v => plain(v) || (v.k === 'el' && elements.get(v.tag)?.kind === 'inline' &&
      !v.attrs.length && v.children.every(inline));
    const flatten = v => plain(v) ? [v] : v.children.flatMap(flatten);
    const prose = views.some(plain);
    const content = prose ? views.flatMap(v => inline(v) ? flatten(v) : [v]) : views;
    for (let at = 0; at < content.length; at++) {
      const v = content[at];
      if (v.k === 'loading' || v.k === 'errored') {
        // Evaluate the body first. Only reads reached while drawing it can
        // select this fallback; a nested boundary consumes its own condition.
        const child = region(r), fallback = region(r);
        child.nodes[0].kind = fallback.nodes[0].kind = 'Boundary';
        const error = v.errName && `${fallback.path}.error`;
        if (error) fallback.fields.push('error: Value = Value {}');
        const inner = new Map(env);
        if (v.errName) inner.set(v.errName, {value:error});
        walk(child, 1, v.body, declare(child,env,v.decls), stack, gates, insideForm);
        walk(fallback, 1, v.fallback, inner, stack, gates, insideForm);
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
          if (list) inner.set(v.name, {value:`${child.path}.item`});
          walk(child, 1, body, declare(child, inner, decls), stack, gates, insideForm);
          port(list ? 'Rows' : 'Show', parent, {child, each, test:v.c, invert, after:r.nodes.length});
        }
      } else if (v.k === 'text' || v.k === 'read') {
        const children = binding(v.e ?? {}, env)?.children;
        if (children) walk(r, parent, children.views, children.env, children.stack, gates, insideForm);
        else {
          const parts = [v];
          while (at+1 < content.length && plain(content[at+1])) parts.push(content[++at]);
          const node = r.nodes.push({parent,kind:'Text',role:r.nodes[parent-1].textRole});
          port('Text', node, {parts});
          const style = r.nodes[parent-1].style;
          if (style) port('Presentation',node,{e:style,env:r.nodes[parent-1].styleEnv,typography:true});
        }
      } else {
        need(v.k === 'el', `view ${v.k}`);
        if (!v.tag) { walk(r, parent, v.children, env, stack, gates, insideForm, domGroups); continue; }
        const component = env.get(v.tag);
        if (component?.def?.k === 'component') {
          const {def} = component;
          need(!stack.includes(def), `recursive-component ${def.name}`);
          const props = new Map();
          for (const {name,e} of v.attrs) props.set(name, binding(e,env) ?? {expr:e,env});
          props.set('children', {children:{views:v.children,env,stack}});
          const inner = new Map(component.env).set(def.props, {props});
          walk(r, parent, def.view, declare(r,inner,def.decls), [...stack,def], gates, insideForm);
          continue;
        }
        const element = elements.get(v.tag);
        need(element, `unknown-element ${v.tag}`);
        const button = element.kind === 'button', field = element.kind === 'field';
        const checkbox = field && v.attrs.some(a=>a.name === 'type' && a.e.v === 'checkbox');
        const form = v.tag === 'form';
        const eventName = form ? 'onSubmit' : checkbox ? 'onChange' : field ? 'onInput' : button ? 'onClick' : null;
        // Each expansion has separate instances of the compiler's binding
        // groups. Child lifetimes and component/slot expansion start fresh.
        for (const a of v.attrs) {
          const key = dom.groups.get(a);
          if (!key) continue;
          if (!domGroups.has(key)) {
            const group = {id:r.domGroups.length+1, reads:[], owned:false};
            r.domGroups.push(group);
            domGroups.set(key,group);
          }
          domGroups.get(key).reads.push({e:a.e,env});
        }
        function observe(name) {
          const a = v.attrs.find(a => a.name === name);
          if (!a || a.e.k === 'lit') return undefined;
          need(dom.placed.has(a), `DOM prop placement for ${v.tag}.${name} (line ${v.line ?? '?'})`);
          const group = domGroups.get(dom.groups.get(a));
          if (!group) return undefined;
          if (!group.owned) r.fields.push(`props${group.id}: Vec<Read> = []`);
          group.owned = true;
          return group.id;
        }
        const type = v.attrs.find(a=>a.name === 'type');
        let submit = false, dynamicSubmit = false;
        if (button) {
          const types = type ? buttonTypes(type.e,env) : [undefined];
          need(types?.length, 'dynamic button type');
          need(!(types.length === 1 && types[0] === 'reset'), 'button type: reset');
          need(!types.includes('reset'), 'dynamic button type (can be reset)');
          // HTML defaults a missing/removed or unsupported keyword to submit.
          const canSubmit = types.some(t => t !== 'button');
          dynamicSubmit = insideForm && canSubmit && types.includes('button');
          submit = insideForm && canSubmit && !dynamicSubmit;
        }
        const multiline = v.tag === 'textarea';
        const hint = v.attrs.find(a=>a.name === 'placeholder')?.e;
        if (hint) need(hint.k === 'lit' && typeof hint.v === 'string','dynamic placeholder');
        const composite = button && v.children.some(x=>x.k === 'el');
        const kind = v.tag === 'hr' ? 'Rule' : v.tag === 'br' ? 'Break' : composite ? 'Pressable' : button ? 'Button' : checkbox ? 'Check' : field ? 'Field' : 'Col';
        const style = v.attrs.find(a => a.name === 'style')?.e;
        const textual = ['inline','text'].includes(element.kind);
        const attrs = Object.fromEntries(v.attrs.map(a=>[a.name,a.e]));
        const role = authoredRole(v.tag, element.kind, attrs, env, r.nodes[parent-1]);
        const node = r.nodes.push({parent,kind,style,styleEnv:env,form,checkbox,multiline,submit,dynamicSubmit,hint:hint?.v,role:textual ? 'Group' : element.role,
          axRole:role?.native, axPresentation:role?.presentation,
          textRole:textual && !role ? element.role : 'Label'});
        const hidden = attrs['aria-hidden'];
        if (hidden) port('AxHidden',node,{e:hidden});
        const block = element.kind !== 'inline' || !!style || !!r.nodes[parent-1].style;
        const site = button || field || v.tag === 'label' || !!role?.native;
        const fromContent = role?.native ? role.fromContent : button || field || v.tag === 'label';
        if (site) port(v.tag === 'label' ? 'LabelFor' : 'AccessName',node,{});
        if (dynamicSubmit) port('Submit',node,{e:type.e});
        r.access.push({node,attrs,env,hidden,block,site,fromContent,open:true});
        if (kind === 'Rule' && !style) port('Presentation',node,{rule:true});
        // Fragments, slots, components and branch/row lifetimes are transparent
        // to the DOM parent relation. Consume a direct-child gate only when we
        // reach an actual element. Its first legend is chosen on each walk.
        const step = code => r.legendSteps.push({before:r.ports.length,code});
        const inherited = gates.map(g => {
          if (!g.direct) return g;
          const {direct, ...gate} = g;
          if (v.tag !== 'legend') return gate;
          gate.applies = `${r.path}.gated${node}`;
          r.fields.push(`gated${node}: bool = false`);
          step(`${gate.applies} = ${direct}`);
          step(`${direct} = true`);
          return gate;
        });
        const disabled = v.attrs.find(a => a.name === 'disabled');
        const own = disabled ? [...inherited, {e:disabled.e,env}] : inherited;
        if ((button || field) && own.length) port('Disabled',node,{gates:own});
        if (button) {
          function label(children) {
            return children.flatMap(x => {
              if (x.k === 'text' || x.k === 'read') return [x];
              need(x.k === 'el' && env.get(x.tag)?.def?.k !== 'component', `button label ${x.k}`);
              return label(x.children);
            });
          }
          port('Text', node, {parts:label(v.children)});
          if (composite) walk(r,node,v.children,env,stack,inherited,insideForm,domGroups);
        } else if (v.tag === 'fieldset' && disabled) {
          const direct = `${r.path}.legend${node}`;
          r.fields.push(`legend${node}: bool = false`);
          step(`${direct} = false`);
          own.at(-1).direct = direct;
          walk(r,node,v.children,env,stack,own,insideForm,domGroups);
        } else if (!field) walk(r, node, v.children, env, stack, inherited, insideForm || form, domGroups);
        const value = v.attrs.find(a=>a.name === 'value')?.e;
        const eventKind = form ? 'Submit' : checkbox ? 'Checked' : field ? 'Field' : 'Activate';
        const event = attrs[eventName];
        const textField = field && !checkbox;
        if (multiline) for (const child of v.children) {
          need(child.k === 'text' || child.k === 'read' && !binding(child.e,env)?.children,
            `textarea child ${child.tag || child.k}; use a text expression`);
        }
        const childDefault = multiline && !value && v.children.length > 0;
        if (textField) port('Field',node,{parts:value ? [{e:value}] : childDefault ? v.children : [],
          domProps:observe('value'),childDefault});
        if (checkbox) port('Checked',node,{e:attrs.checked ?? {k:'lit',v:false},domProps:observe('checked')});
        const ref = v.attrs.find(a=>a.name === 'ref')?.e;
        if (ref) {
          need(button || field, `ref on ${v.tag}`);
          r.fields.push(`bound${node}: bool = false`);
        }
        for (const {name,e} of v.attrs) {
          if (name === 'style') port('Presentation',node,{e});
          else if (name === 'disabled' || name === 'ref') continue;
          else if (name === 'checked' && checkbox) continue;
          else if (name === 'aria-pressed') port('Selected',node,{e});
          else if (name === eventName) port('Bind',node,{ref,site:sites.push({r,env,event:e,node,eventKind,childDefault})});
          else need(['class','type','for','id','role','placeholder','value'].includes(name)
            || name.startsWith('aria-') || name.startsWith('data-'), `attribute ${name}`);
        }
        if (field && !event) port('Bind',node,{ref,site:sites.push({r,env,node,eventKind,childDefault})});
        else if ((button || field) && !event) port('Bind',node,{ref});
        r.access.push({node,hidden,block,site,open:false});
      }
    }
  }
  const program = plan.modules.get(plan.entry), root = region();
  walk(root, 1, program.view, module(plan.entry), []);
  for (const r of templates) for (const p of r.ports) if (p.child)
    p.before = r.nodes.findIndex((n,i) => i >= p.after && n.parent === p.node) + 1;
  // A lifetime wrapper is not an authored layout box. Pass through the
  // fill requirement of its top-level children (including nested shows).
  for (const r of templates.toReversed()) {
    if (!r.parent || r.list) continue;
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
