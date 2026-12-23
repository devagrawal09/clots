const containers = new Set(['section', 'main', 'article', 'header', 'footer', 'div', 'ul', 'ol']);
const lines = new Set(['p', 'li']);
const labels = new Set(['b', 'em', 'i', 'span', 'small', 'code', 'mark', 's', 'del', 'ins', 'strong', 'label']);
const literal = value => ({op:'literal', value});
const conditional = (test, yes, no) => ({op:'cond', test, then:yes, else:no});
const one = xs => Array.isArray(xs) && xs.length === 1 ? xs[0] : undefined;
const knownKeys = (obj, keys) => obj && Object.keys(obj).every(k => keys.includes(k));

// Only fold tests whose result follows without consulting any reactive data.
function constantTruth(expr) {
  switch (expr?.op) {
    case 'literal':
      if (knownKeys(expr, ['op','value']) &&
          (typeof expr.value === 'boolean' || typeof expr.value === 'string' || Number.isSafeInteger(expr.value))) return Boolean(expr.value);
      break;
    case 'not': {
      if (!knownKeys(expr, ['op','value'])) break;
      const value = constantTruth(expr.value);
      if (value !== undefined) return !value;
      break;
    }
    case 'cond': {
      if (!knownKeys(expr, ['op','test','then','else'])) break;
      const test = constantTruth(expr.test);
      if (test !== undefined) return constantTruth(test ? expr.then : expr.else);
      break;
    }
    case 'and': case 'or': {
      if (!knownKeys(expr, ['op','left','right'])) break;
      const left = constantTruth(expr.left);
      if (left !== undefined) {
        return left === (expr.op === 'or') ? left : constantTruth(expr.right);
      }
      break;
    }
  }
}

const deadFor = node => node.each?.op === 'array' && knownKeys(node.each, ['op','items']) &&
  Array.isArray(node.each.items) && node.each.items.length === 0 ||
  node.each?.op === 'filter' && knownKeys(node.each, ['op','array','param','body']) &&
  typeof node.each.param === 'string' && constantTruth(node.each.body) === false;

// Lower only markup. Expressions and event steps stay in the checked RX
// dialect for the shared expression/action emitter; registry and mount sites
// can both enumerate the same preorder IR.
export function listIR(plan, need) {
  need(plan?.version === 2, 'expected a v2 store list plan');
  need(Array.isArray(plan.sources) && Array.isArray(plan.memos) && Array.isArray(plan.actions), 'invalid list plan declarations');
  need(plan.sources.some(s => s?.kind === 'store'), 'expected a store for the list');
  need(![...plan.sources, ...plan.memos].some(s => s.name === '__nonempty'), 'reserved list signal __nonempty');
  const section = one(plan.markup);
  need(section?.kind === 'element' && containers.has(section.tag), 'expected one root container for a list');
  const root = [], row = [], unused = [];
  let loop, show, rowSource;

  function shape(node, keys, feature) {
    need(knownKeys(node, keys), `unsupported ${feature} property`);
  }
  function parts(node, feature) {
    need(Array.isArray(node[feature]), `expected ${node.kind} ${feature}`);
    return node[feature];
  }
  function element(node) {
    need(node.attrs === undefined || Array.isArray(node.attrs) && node.attrs.length === 0,
      `unsupported attributes on ${node.tag}`);
    shape(node, ['kind','tag','attrs','events','children'], `element ${node.tag}`);
    parts(node, 'events');
    parts(node, 'children');
  }
  function textValue(node) {
    shape(node, ['kind','value'], 'text');
    const expr = node.value;
    need(expr?.op, 'expected text expression');
    if (expr.op === 'literal') {
      shape(expr, ['op','value'], 'literal text');
      need(typeof expr.value === 'string' || Number.isSafeInteger(expr.value), 'unsupported literal label');
    }
    return expr;
  }
  function concat(values) {
    if (!values.length) return literal('');
    if (values.length === 1) return values[0];
    return values.reduce((left, right) => ({op:'add', left, right}), literal(''));
  }
  function values(children) {
    return children.map(n => {
      if (n.kind === 'text') return textValue(n);
      need(n.kind === 'show', 'unsupported nested markup inside a label');
      checkShow(n);
      need([...n.children, ...n.fallback].every(c => c.kind === 'text'), 'Show inside a label must contain only text');
      const fold = constantTruth(n.when);
      if (fold !== undefined) return concat(values(fold ? n.children : n.fallback));
      return conditional(n.when, concat(values(n.children)), concat(values(n.fallback)));
    });
  }
  function checkShow(node) {
    shape(node, ['kind','when','children','fallback'], 'Show');
    need(node.when?.op, 'expected Show condition');
    parts(node, 'children');
    parts(node, 'fallback');
  }
  function checkFor(node) {
    shape(node, ['kind','each','item','key','children'], 'For');
    need(node.each?.op && typeof node.item === 'string' && node.item && node.key === 'identity', 'expected identity For with an item binding');
    parts(node, 'children');
  }
  function add(nodes, parent, tag, kind, token, role) {
    nodes.push({parent, name:parent ? `${tag}-${nodes.length + 1}` : '', kind, w:480, h:24, token, role, ports:[]});
    return nodes.length;
  }
  function label(node, vals) {
    if (vals.every(expr => expr.op === 'literal')) node.label = vals.map(expr => String(expr.value)).join('');
    else node.ports.push({port:'Text', values:vals});
  }
  function text(nodes, parent, tag, vals) {
    const at = add(nodes, parent, tag, 'Text', 5, 'Label');
    label(nodes[at - 1], vals);
  }

  let branch;
  function lowerShow(node, nodes, parent) {
    checkShow(node);
    const child = one(node.children);
    if (child?.kind === 'for' && !deadFor(child)) {
      need(nodes === root && !loop, 'only one nonempty For is supported');
      checkFor(child);
      const when = node.when;
      need(when.op === 'gt' && when.left?.op === 'length' &&
        when.left.array?.op === 'read' && child.each.op === 'read' && when.left.array.source === child.each.source &&
        when.right?.op === 'literal' && when.right.value === 0, 'For requires a matching nonempty Show guard');
      shape(when, ['op','left','right'], 'nonempty guard');
      shape(when.left, ['op','array'], 'nonempty guard length');
      shape(when.left.array, ['op','source'], 'nonempty guard read');
      shape(when.right, ['op','value'], 'nonempty guard zero');
      rowSource = one(child.children);
      need(rowSource?.kind === 'element' && rowSource.tag === 'p', 'For requires one p row template');
      loop = child;
      show = node;
      const at = add(nodes, parent, 'rows', 'Scroll', 7, 'ScrollView');
      branch={at,parent};
      nodes[at - 1].ports.push({port:'Rows',local:1,node:1});
      lowerElement(rowSource, row, 0);
      if (node.fallback.length) {
        const fallback = one(node.fallback);
        need(fallback?.kind === 'text' || fallback?.kind === 'element' && labels.has(fallback.tag),
          'nonempty list fallback must be a passive text label');
        if (fallback.kind === 'element') {
          element(fallback);
          need(!fallback.events.length, 'nonempty list fallback cannot bind events');
        }
        const vals = values(fallback.kind === 'text' ? [fallback] : fallback.children);
        need(vals.every(e=>e.op==='literal'),'dynamic For fallback requires a branch-local text projection');
        branch.empty=vals.map(v=>String(v.value)).join('');
      }
      return;
    }
    const fold = constantTruth(node.when);
    if (fold !== undefined) return lowerChildren(fold ? node.children : node.fallback, nodes, parent);
    const fallback = one(node.fallback);
    if (child?.kind === 'element' && fallback?.kind === 'element' &&
        child.tag === fallback.tag && labels.has(child.tag)) {
      element(child);
      element(fallback);
      need(!child.events.length && !fallback.events.length, 'conditional label cannot bind events');
      return text(nodes, parent, child.tag, [
        conditional(node.when, concat(values(child.children)), concat(values(fallback.children)))
      ]);
    }
    need(false, 'Show changes element topology; only matching passive labels can be conditional');
  }

  function lowerChildren(children, nodes, parent) {
    let pending = [];
    function flush() {
      if (pending.length) {
        // There must already be one text position in both states. Otherwise a
        // retained blank label would change layout and accessibility.
        need(pending.some(n => n.kind === 'text' || (n.children.length && n.fallback.length)),
          'Show changes the presence of a text label');
        text(nodes, parent, 'text', values(pending));
      }
      pending = [];
    }
    for (const child of children) {
      if (child?.kind === 'text' || child?.kind === 'show' && Array.isArray(child.children) &&
          Array.isArray(child.fallback) && [...child.children, ...child.fallback].every(c => c.kind === 'text')) {
        pending.push(child);
        continue;
      }
      flush();
      switch (child?.kind) {
        case 'element': lowerElement(child, nodes, parent); break;
        case 'show': lowerShow(child, nodes, parent); break;
        case 'for':
          checkFor(child);
          need(deadFor(child), 'only one nonempty For, inside a matching Show, is supported');
          unused.push(child);
          break;
        default: need(false, `unsupported list markup ${child?.kind}`);
      }
    }
    flush();
  }

  function lowerElement(node, nodes, parent) {
    element(node);
    const tag = node.tag;
    if (tag === 'button' || labels.has(tag)) {
      const button = tag === 'button';
      const at = add(nodes, parent, tag, button ? 'Button' : 'Text', button ? 4 : 5, button ? 'Button' : 'Label');
      const spec = nodes[at - 1];
      label(spec, values(node.children));
      if (node.events.length) {
        const event = one(node.events);
        need(button && event?.name === 'onClick', `unsupported event on ${tag}; expected one button onClick`);
        shape(event, ['name','steps'], 'onClick');
        need(Array.isArray(event.steps) && event.steps.length > 0, 'expected onClick steps');
        spec.ports.push({port:'Bind', steps:event.steps});
      }
      return;
    }
    need(lines.has(tag) || containers.has(tag), `unsupported list element ${tag}`);
    need(!node.events.length, `unsupported event on ${tag}`);
    const kind = lines.has(tag) ? 'Row' : 'Col';
    const at = add(nodes, parent, tag, kind, parent ? 0 : nodes === row ? 1 : 3, 'Group');
    lowerChildren(node.children, nodes, at);
  }

  function measure(nodes) {
    const children = nodes.map(() => []);
    nodes.forEach((n, i) => { if (n.parent) children[n.parent - 1].push(i); });
    function size(at, width) {
      const n = nodes[at], kids = children[at];
      n.w = width;
      if (n.kind === 'Scroll') n.h = 216;
      if (n.kind === 'Button' && nodes === root) n.h = 32;
      if (n.kind === 'Row') {
        const weight = i => nodes[i].kind === 'Button' ? 1 : 3;
        const total = kids.reduce((sum, i) => sum + weight(i), 0);
        let used = 0, units = 0;
        for (const i of kids) {
          units += weight(i);
          const edge = Math.floor(width * units / total);
          need(edge > used, 'too many children for a fixed-width row');
          n.h = Math.max(n.h, size(i, edge - used));
          used = edge;
        }
      } else if (n.kind === 'Col') {
        n.h = Math.max(at === 0 ? 300 : n.h, kids.reduce((sum, i) => sum + size(i, width), 0));
      }
      return n.h;
    }
    size(0, 480);
  }
  lowerElement(section, root, 0);
  need(loop, 'expected one nonempty list Show/For');
  // The shared keyed lowering proves the live list's provenance and key
  // safety. A dead filter may be elided only when it reads that known array
  // or its direct filter input, not an unchecked computation.
  const primaryMemo = plan.memos.find(m => m.name === loop.each.source)?.value;
  const input = primaryMemo?.op === 'filter' ? primaryMemo.array : undefined;
  for (const node of unused) {
    if (node.each.op !== 'filter') continue;
    const array = node.each.array;
    need(array?.op === 'read' && knownKeys(array, ['op','source']) &&
      (array.source === loop.each.source || input?.op === 'read' && array.source === input.source),
      'empty For must filter a known list array');
  }
  measure(root);
  measure(row);
  // A conditional range is an in-flow Show hole, never a permanent blank
  // label. Extract the measured Scroll into its own template. Preserve its
  // original site path and the next sibling anchor across the extraction.
  const {at,parent}=branch;
  const [feed]=root.splice(at-1,1);
  for(const n of root) if(n.parent>at) n.parent--;
  const before=root.findIndex((n,i)=>i>=at-1 && n.parent===parent)+1;
  const gate={port:'Show',branch:true,before,arm:[{...feed,parent:0,name:''}]};
  if(branch.empty!==undefined) gate.fallback=[{parent:0,name:'',kind:'Text',w:feed.w,h:24,token:5,
    role:'Label',label:branch.empty,ports:[]}];
  root[parent-1].ports.push(gate);
  for(let i=parent;i;i=root[i-1].parent) {
    const n=root[i-1];
    if(n.parent) n.hug=true;
  }
  return {root, row, loop, show, rowSource, feed, gate};
}
