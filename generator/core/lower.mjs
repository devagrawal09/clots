// Turns the state, expressions, handlers and actions of a checked plan into straight-line
// Blood statements. The caller owns everything about the screen: it passes a target, and gets
// back the pieces to assemble. Nothing here is a runtime interpreter.
export class Unsupported extends Error {
  name = 'Unsupported';
}
function need(ok, reason) {
  if (!ok) throw new Unsupported(`clots: ${reason}`);
}
function shape(obj, keys, where) {
  need(obj && typeof obj === 'object' && !Array.isArray(obj), `expected ${where}`);
  for (const key of Object.keys(obj)) need(keys.includes(key), `unsupported ${where}.${key}`);
  for (const key of keys) need(Object.hasOwn(obj, key), `missing ${where}.${key}`);
}
function list(xs, where) {
  need(Array.isArray(xs), `expected array at ${where}`);
  return xs;
}
export function quote(s) {
  need(typeof s === 'string' && s.isWellFormed(), 'expected Unicode string');
  // Plan names never become Blood identifiers. Escape interpolation too.
  return '"' + s.replace(/["\\$\x00-\x1f]/gu, c => c === '$' ? '$$' : `\\u{${c.codePointAt(0).toString(16)}}`) + '"';
}
function literal(v, str) {
  if (typeof v === 'boolean') return `Value.Flag(${v})`;
  if (typeof v === 'string') return `Value.Text(${str(v)})`;
  need(Number.isSafeInteger(v), `unsupported literal ${JSON.stringify(v)}`);
  return `Value.Num(${v})`;
}
const indent = s => s.split('\n').map(line => `    ${line}`).join('\n');
const block = lines => `{\n${indent(lines.join('\n'))}\n}`;

// An optimistic source starts from a whole number that is known when the app starts.
function numericBase(e) {
  return e?.op === 'literal' ? Number.isSafeInteger(e.value)
    : e?.op === 'add' && numericBase(e.left) && numericBase(e.right);
}

// Exactly one of the two targets is given:
//   store   an app with a list in a store: {literalSlot, keyed, keyArgument, resumeArgument,
//           pointMap, countOnly, seed, emit}. emit(ctx) returns the result.
//   scalar  an app without a store: a function that takes ctx and returns the result.
export function lower(plan, {store: storeTarget, scalar: scalarTarget}) {
  const str = storeTarget ? s => storeTarget.literalSlot(quote(s)) : quote;
  need(plan?.version === 2, `expected plan version 2, got ${plan?.version}`);
  shape(plan, ['version','component','hosts','sources','memos','actions','markup'], 'plan');
  const hosts = new Map(), actions = new Map(), lanes = new Map(), bases = new Set();
  const starts = [], resumes = [];
  const store = list(plan.sources,'sources').some(s => s?.kind === 'store');
  const fields = new Map();
  let rowName, claimSource = '';
  function intern(key) {
    need(store && typeof key === 'string', `unsupported store field ${key}`);
    if (!fields.has(key)) fields.set(key, fields.size);
    return fields.get(key);
  }
  if (store) {
    need(list(plan.actions,'actions').length <= 1, 'multiple store actions');
    need(list(plan.hosts,'hosts').length <= 1, 'multiple store hosts');
    need(plan.sources.filter(s => s.kind === 'optimistic').length <= 1, 'multiple optimistic store lanes');
  }
  // Name the unsupported source even if its host signature also differs.
  for (const s of list(plan.sources, 'sources')) {
    need(['signal', 'optimistic','store'].includes(s?.kind), `unsupported source ${s?.kind} ${s?.name}`);
  }
  for (const h of list(plan.hosts, 'hosts')) {
    shape(h, ['name','params','returns'], 'host');
    need(!hosts.has(h.name) && typeof h.name === 'string', `duplicate or invalid host ${h.name}`);
    if (store) need(h.params.length === 1 && h.params[0] === 'number' && ['string','boolean','number'].includes(h.returns), `unsupported store host signature ${h.name}`);
    else need(!list(h.params, 'host params').length && h.returns === 'number', `unsupported host signature ${h.name}: expected () => number`);
    hosts.set(h.name, hosts.size);
  }
  const slots = new Map(), computes = [], handlers = [], init = [];
  let serial = 0;
  const temp = () => `v${++serial}`;
  const bind = (out, code) => {
    const name = temp();
    out.push(`let ${name} = ${code}`);
    return name;
  };
  function slot(name) {
    need(slots.has(name), `unknown or forward read ${name}`);
    return slots.get(name);
  }
  // Lower in evaluation order: don't lend `mut g` to two arguments. Branches
  // own their read statements so that untaken arms never acquire edges.
  function expr(e, out, by, local, draftTx) {
    const dataRead = cell => draftTx === undefined
      ? `read(mut g, ${cell}, ${by})` : `draft(g, ${cell}, ${draftTx})`;
    const emit = code => bind(out, code);
    const sub = value => expr(value, out, by, local, draftTx);
    const check = (...fields) => shape(e, ['op', ...fields], 'expression');
    switch (e?.op) {
      case 'object': case 'array': {
        need(store, `unsupported expression ${e.op} without a store`);
        const array = e.op === 'array';
        check(array ? 'items' : 'fields');
        const keys = [], values = [];
        for (const f of list(array ? e.items : e.fields, e.op)) {
          if (!array) {
            shape(f, ['key','value'], 'field');
            const key = intern(f.key);
            need(!keys.includes(key), `duplicate field ${f.key}`);
            keys.push(key);
          }
          values.push(sub(array ? f : f.value));
        }
        return emit(`pack(mut g, [${keys.join(', ')}], [${values.map(x => `move ${x}`).join(', ')}], ${array})`);
      }
      case 'get': {
        check('object','key');
        const cell = emit(`field(g, ${sub(e.object)}, ${intern(e.key)})`);
        return emit(dataRead(cell));
      }
      case 'length': {
        check('array');
        need(store, 'length without a store');
        // Only the count escapes; no observable array identity, index cells,
        // owner or length subscription is needed for this temporary.
        if (storeTarget?.countOnly && e.array.op === 'filter') {
          const filter = e.array;
          shape(filter, ['op','array','param','body'], 'filter');
          const xs = sub(filter.array), n = emit(`size(mut g, ${xs}, ${by})`);
          const index = temp(), count = temp(), loop = [];
          const cell = bind(loop, `at(g, ${xs}, ${index})`);
          const item = bind(loop, `read(mut g, ${cell}, ${by})`);
          const keep = expr(filter.body, loop, by, new Map(local).set(filter.param, item));
          out.push(`let ${count}: i64 = 0`, `for ${index} in 0..${n} ${block([...loop,`if truth(${keep}) { ${count} += 1 }`])}`);
          return emit(`Value.Num(${count})`);
        }
        return emit(`Value.Num(size(mut g, ${sub(e.array)}, ${by}).to_i64())`);
      }
      case 'map': case 'filter': case 'findIndex': {
        check('array','param','body');
        need(store, `${e.op} without a store`);
        const xs = sub(e.array), n = emit(`size(mut g, ${xs}, ${by})`);
        const index = temp(), result = temp(), loop = [], find = e.op === 'findIndex';
        const cell = bind(loop, `at(g, ${xs}, ${index})`);
        const item = bind(loop, dataRead(cell));
        const value = expr(e.body, loop, by, new Map(local).set(e.param, item), draftTx);
        if (e === storeTarget?.pointMap) {
          // Preserve list identity but share all unaffected cells. This is
          // only proven for a pure keyed replacement with an identity else.
          out.push(`let ${result}: Vec<Value> = []`, `let ${index} = key_offset(g, ${xs}, ${n}, ${storeTarget.keyArgument})`,
            `if ${index} < ${n} ${block([...loop,`${result}.push(move ${value})`])}`);
          return emit(`overlay(mut g, ${xs}, ${n}, ${index}, move ${result})`);
        }
        out.push(find ? `let ${result}: i64 = -1` : `let ${result}: Vec<Value> = []`);
        loop.push(find ? `if truth(${value}) { ${result} = ${index}.to_i64(); break }`
          : e.op === 'map' ? `${result}.push(move ${value})` : `if truth(${value}) { ${result}.push(move ${item}) }`);
        out.push(`for ${index} in 0..${n} ${block(loop)}`);
        return emit(find ? `Value.Num(${result})` : `pack(mut g, [], move ${result}, true)`);
      }
      case 'local':
        check('name');
        if (local instanceof Map && local.has(e.name)) {
          const binding = local.get(e.name);
          return emit(binding === 'arg' ? 'arg.clone()' : `${binding}.clone()`);
        }
        if (rowName && e.name === rowName) return emit(by === '0' ? 'item.clone()' : 'g.nodes[id].item.clone()');
        need(local && e.name === local, `unbound action local ${e.name}`);
        return emit('previous.clone()');
      case 'literal': check('value'); return emit(literal(e.value, str));
      case 'read': check('source'); return emit(`read(mut g, ${slot(e.source)}, ${by})`);
      case 'not': check('value'); return emit(`Value.Flag(!truth(${sub(e.value)}))`);
      case 'cond': case 'and': case 'or': {
        const cond = e.op === 'cond';
        if (cond) check('test','then','else'); else check('left','right');
        const t = sub(cond ? e.test : e.left);
        const arm = value => {
          const body = [];
          const result = value === undefined ? `${t}.clone()` : expr(value, body, by, local, draftTx);
          return block([...body, result]);
        };
        return emit(`if truth(${t}) ${arm(cond ? e.then : e.op === 'and' ? e.right : undefined)} else ${arm(cond ? e.else : e.op === 'or' ? e.right : undefined)}`);
      }
      case 'add': case 'eq': case 'ne': case 'lt': case 'le': case 'gt': case 'ge': {
        check('left','right');
        const a = sub(e.left), b = sub(e.right);
        if (e.op === 'add') return emit(`add(${a}, ${b})`);
        const op = {eq:'==', ne:'!=', lt:'<', le:'<=', gt:'>', ge:'>='}[e.op];
        return emit(e.op === 'eq' || e.op === 'ne' ? `Value.Flag(${a} ${op} ${b})`
          : `Value.Flag(number(${a}) ${op} number(${b}))`);
      }
      default: need(false, `unsupported expression ${e?.op}`);
    }
  }
  function computation(e) {
    const body = [];
    const result = expr(e, body, 'id');
    return computes.push(block([...body, result]));
  }
  function register(name, code) {
    need(typeof name === 'string' && !slots.has(name), `invalid or duplicate name ${name}`);
    slots.set(name, slots.size + 1);
    // Collection fields also allocate graph slots. Reserve the deterministic
    // source and memo numbers before constructing any collection literals.
    if (store) init.push(`g.free.push(${slots.size})`);
    init.push(`let _ = ${code}`);
  }
  for (const s of list(plan.sources, 'sources')) {
    shape(s, ['kind','name','seed'], s.kind);
    if (s.kind === 'store') need(s.seed.op === 'object', 'store requires a record seed');
    if (store && s.kind === 'optimistic' && s.seed.op !== 'read') {
      need(s.seed.op === 'get' && s.seed.object.op === 'read' && plan.sources[slot(s.seed.object.source)-1].kind === 'store', 'optimistic store requires a direct list field');
      lanes.set(s.name, s.seed);
    } else if (s.kind === 'optimistic') {
      need(s.seed?.op === 'read' && slots.has(s.seed.source), 'optimistic seed must read an earlier signal');
      const base = slot(s.seed.source);
      need(plan.sources[base - 1].kind === 'signal' && !bases.has(base), 'shared or derived optimistic base');
      need(numericBase(plan.sources[base - 1].seed), 'optimistic base must be a constant integer expression (literal or sum)');
      bases.add(base);
      lanes.set(s.name, {id: lanes.size, base});
    }
    const value = s.kind === 'store'
      ? storeTarget.seed({s, init, expr, bind, intern, block}) : expr(s.seed, init, '0');
    register(s.name, `alloc(mut g, 0, Node { kind: .Signal, value: move ${value} })`);
    if (store && s.kind === 'optimistic') {
      const base = s.seed.op === 'read' ? slot(s.seed.source)
        : bind(init, `field(g, g.nodes[${slot(s.seed.object.source)}].value, ${intern(s.seed.key)})`);
      init.push(`g.actions.lanes.push(Lane { base: ${base}, shown: ${slot(s.name)} })`);
    }
  }
  for (const m of list(plan.memos, 'memos')) {
    shape(m, ['name','value'], 'memo');
    if (storeTarget) register(m.name, 'alloc(mut g, 0, Node { kind: .Signal })');
    else register(m.name, `create(mut g, 0, Node { kind: .Memo, code: ${computation(m.value)} })`);
  }
  function write(s, body, local, hold, replyPath=false) {
    need(s.op === 'write', `unsupported continuation ${s.op}`);
    shape(s, s.path ? ['op','source','path','value'] : ['op','source','value'], 'write');
    let id = slot(s.source);
    const source = plan.sources[id - 1];
    const tx = hold ? 'f.tx' : '0';
    if (s.path) {
      need(source?.kind === 'store' && list(s.path,'path').length, 'expected nonempty store path');
      for (const part of s.path) {
        const v = bind(body, `draft(g, ${id}, ${tx})`);
        if ('key' in part) {
          shape(part,['key'],'path');
          id = bind(body, `field(g, ${v}, ${intern(part.key)})`);
        } else {
          shape(part,['index'],'path');
          const j = expr(part.index, body, '0', local, hold ? undefined : tx);
          const k = bind(body, `number(${j})`);
          body.push(`if ${k} < 0 || ${k} >= g.heap.data[ref_id(${v})].cells.len().to_i64() { ${replyPath && s.path.length === 3 && s.path[2].key ? "return false" : `g.heap.error = .Some("store path index $${k}"); return${replyPath ? " false" : ""}`} }`);
          id = bind(body, `at(g, ${v}, ${k}.to_u64())`);
        }
      }
    } else need(source?.kind === 'signal', `plain write to ${source?.kind ?? 'memo'}`);
    const value = expr(s.value, body, '0', local);
    body.push(`g.actions.writes.push(Write { cell: ${id}, value: move ${value} })`);
  }
  function claim(a) {
    need(a.params.length === 1, `unsupported store action parameters: ${a.name}`);
    const [guess, attempt] = a.steps;
    need(a.steps.length === 2 && guess?.op === 'optimistic' && attempt?.op === 'try', `unsupported store action ${a.name}: expected optimistic then try/await`);
    const scalar = guess.value && lanes.get(guess.source)?.base !== undefined;
    shape(guess, ['op','source',scalar?'value':'updater'], 'optimistic');
    if (!scalar) shape(guess.updater, ['param','body'], 'optimistic updater');
    const shown = slot(guess.source), base = lanes.get(guess.source);
    need(base && (scalar || guess.updater.body.op === 'map'), 'expected optimistic list map');
    shape(attempt, ['op','body','catch'], 'try');
    const [wait, ...success] = attempt.body;
    need(wait?.op === 'await' && hosts.has(wait.host), 'expected one store host await');
    shape(wait, ['op','host','args','bind'], 'await');
    need(wait.args.length === 1 && wait.args[0].op === 'local' && wait.args[0].name === a.params[0], 'store host arguments');
    const locals = new Map([[a.params[0], 'arg']]);
    const start = scalar ? [] : [`let previous = previous_guess(g, ${shown})`];
    const value = scalar ? expr(guess.value,start,'0',locals) : expr(guess.updater.body, start, '0', new Map(locals).set(guess.updater.param,'previous'));
    start.push(`issue(mut g, 0, ${shown}, move ${value}, 1, 0, ${str(wait.host)}, .Some(${storeTarget.keyArgument}))`);
    const yes = [], no = [];
    for (const s of success) write(s, yes, new Map(locals).set(wait.bind, 'result'), true, true);
    for (const s of attempt.catch) write(s, no, locals, true);
    actions.set(a.name, 1);
    claimSource = `priv fn claim(mut g: Graph, arg: Value) ${block(start)}
priv fn assignment_success(mut g: Graph, f: Flight, arg: Value, result: Value) -> bool ${block([...yes,'true'])}
priv fn assignment_failure(mut g: Graph, f: Flight, arg: Value) ${block(no)}
priv fn resume_action(mut g: Graph, f: Flight, reply: Option<Value>) {
    let arg = ${storeTarget.resumeArgument}
    let rejected = true
    if reply is .Some(result) { rejected = !assignment_success(mut g, f, arg, result) }
    if rejected && g.heap.error is .None { assignment_failure(mut g, f, arg) }
    settle(mut g, f.tx, ${str(a.name)})
}`;
  }
  // Compile the two halves of the supported action. No step list or local
  // environment survives code generation. Check even unreachable actions.
  for (const a of list(plan.actions, 'actions')) {
    shape(a, ['name','params','steps'], 'actions');
    need(typeof a.name === 'string' && !actions.has(a.name) && !slots.has(a.name), `duplicate action ${a.name}`);
    if (store) { claim(a); continue; }
    need(!list(a.params, 'action params').length, `action parameters: ${a.name}`);
    const [guess, attempt] = list(a.steps, 'action steps');
    need(a.steps.length === 2 && guess?.op === 'optimistic' && attempt?.op === 'try',
      `unsupported action ${a.name}: expected optimistic then try/await`);
    const lane = lanes.get(guess.source);
    need(lane, `unknown optimistic source ${guess.source}`);
    const shown = slot(guess.source), body = [];
    shape(guess, ['op','source', 'updater' in guess ? 'updater' : 'value'], 'optimistic');
    let result;
    if ('updater' in guess) {
      shape(guess.updater, ['param','body'], 'optimistic updater');
      body.push(`let previous = previous_guess(g, ${shown})`);
      result = expr(guess.updater.body, body, '0', guess.updater.param);
    } else result = expr(guess.value, body, '0');
    shape(attempt, ['op','body','catch'], 'try');
    need(!list(attempt.catch, 'catch').length, `non-empty catch in ${a.name}`);
    const [wait, write] = list(attempt.body, 'try body');
    need(attempt.body.length === 2 && wait?.op === 'await' && write?.op === 'write',
      `unsupported await sequence in ${a.name}: expected one await and one write`);
    shape(wait, ['op','host','args','bind'], 'await');
    need(hosts.has(wait.host) && !list(wait.args, 'await args').length, `unknown host or host arguments: ${wait.host}`);
    shape(write, ['op','source','value'], 'action write');
    need(slot(write.source) === lane.base && write.value?.op === 'local' && write.value.name === wait.bind,
      `action ${a.name} must write its awaited result to its optimistic base`);
    shape(write.value, ['op','name'], 'await result');
    const code = resumes.push(`land(mut g, f.tx, ${lane.base}, reply, ${str(a.name)})`);
    body.push(`issue(mut g, ${lane.id}, ${shown}, move ${result}, ${code}, ${hosts.get(wait.host)}, ${str(wait.host)}, .None)`);
    starts.push(block(body));
    actions.set(a.name, code);
  }
  const async = actions.size > 0;
  if (async) {
    for (const _ of hosts) init.push('g.actions.calls.push(0)');
    if (!store) for (const [name,lane] of lanes) init.push(`g.actions.lanes.push(Lane { base: ${lane.base}, shown: ${slot(name)} })`);
  }
  function handler(events) {
    if (!list(events, 'events').length) return 0;
    need(events.length === 1 && events[0]?.name === 'onClick', 'only one onClick per element');
    shape(events[0], ['name','steps'], 'event');
    const body = [];
    for (const s of list(events[0].steps, 'steps')) {
      if (s?.op === 'call') {
        need(actions.has(s.action), `unsupported handler step call: unknown action ${s.action}`);
        shape(s, ['op','action','args'], 'call');
        need(events[0].steps.length === 1 && !list(s.args, 'call args').length, 'mixed action handler or call arguments');
        body.push(`start_action(mut g, ${actions.get(s.action)})`);
        continue;
      }
      need(s?.op === 'write', `unsupported handler step ${s?.op}`);
      shape(s, ['op','source','value'], 'write');
      const id = slot(s.source);
      need(id <= plan.sources.length, `write to memo ${s.source}`);
      need(!bases.has(id) && !lanes.has(s.source), 'plain write to optimistic source or its base');
      const value = expr(s.value, body, '0');
      body.push(async ? `g.actions.writes.push(Write { cell: ${id}, value: move ${value} })`
        : `stage(mut g, ${id}, move ${value})`);
    }
    return handlers.push(block(body));
  }
  if (store) {
    const n = slots.size;
    init.unshift(`for _ in 0..${n} { g.nodes.push(Node { kind: .Signal }) }`);
  }
  if (storeTarget) {
    need(store && async, 'expected a store and an action for the UI target');
    return storeTarget.emit({init, computes, claimSource, expr, write, slot, intern, block, str, need,
      inRow(name, fn) {
        rowName = name;
        try { return fn(); } finally { rowName = undefined; }
      }});
  }
  need(!store, 'store in scalar target');
  return scalarTarget({init, computes, handlers, starts, resumes, async, expr, handler, slot, block, str, need});
}
