import {actionInference} from '../../frontend/reader/infer.ts';

export class Unsupported extends Error { name = 'Unsupported'; }
export function need(ok, what) {
  if (!ok) throw new Unsupported(`clots: ${what}`);
}
// Keep AST tags out of author-facing errors, including fallback refusals.
export function syntax(node) {
  const term = {mfor:'for loop', mif:'if condition', sif:'if statement', eq:'memo',
    typedecl:'type declaration', lit:'literal', id:'name', bin:'binary operation',
    un:'unary operation', arr:'array', rec:'record', tpl:'template string', fn:'function',
    expr:'expression', stylemap:'style map', serverfn:'server function', read:'interpolation',
    write:'assignment', member:'property access', index:'index access'}[node.k];
  if (node.k === 'el') return `<${node.tag}>`;
  return `${term ?? node.k}${node.name ? ` ${node.name}` : ''}`;
}
export const block = lines => `{\n${lines.join('\n').split('\n').map(x => '    ' + x).join('\n')}\n}`;
export const quote = s => '"' + s.replace(/["\\$\x00-\x1f]/gu, c => c === '$' ? '$$' : `\\u{${c.codePointAt(0).toString(16)}}`) + '"';

// Caller expressions and closures retain the scope in which they were passed.
export function binding(e, env) {
  if (e.k === 'id') return env.get(e.name);
  if (e.k === 'member') {
    const props = binding(e.o, env)?.props;
    if (props) return props.get(e.p) ?? {omitted:true,expr:{k:'lit',v:undefined},env};
  }
  if (e.k === 'fn') return {def: e, env};
}

// Emit straight-line temporaries to preserve evaluation order and avoid a
// mutable borrow of the arena spanning another expression.
export function emitter(plan) {
  let serial = 0;
  const temp = () => `v${++serial}`;
  const fields = new Map();
  const continuations = [], jobs = [], memos = [];
  function key(name) {
    if (!fields.has(name)) fields.set(name, fields.size + 1);
    return fields.get(name);
  }
  const letVar = (out, code) => {
    const id = temp();
    out.push(`let ${id} = ${code}`);
    return id;
  };
  // The imperative failure scope belongs to generated control flow, not
  // heap.tracking (a graph read can also be untracked). A child catch
  // consumes only the failures emitted in its own protected body.
  const failureScope = () => ({possible:false});
  const catchFailure = (body, handler) =>
    `try ${block(body)} catch { SnapshotFailure {reason} => ${block(handler)} }`;
  function boundary(body, failure) {
    // An uncaught imperative read ends this invocation; keep prior staged
    // writes for the normal publication and do not run the remaining body.
    // Checked actions reject uncaught failures at source. The pinned plain
    // handler/apply interpreter ends its run without a process trap; native
    // reporting of uncaught handler errors is not specified here.
    return failure.possible ? [`try ${block(body)} catch { SnapshotFailure { .. } => () }`] : body;
  }
  function bindFailure(name, env, out, reason) {
    if (!name) return;
    const err = letVar(out, 'allocate(mut app.heap, .Record)');
    out.push(`put(mut app.heap, ${err}, ${key('message')}, ${reason})`);
    env.set(name, {value:err});
  }
  function apply({def, env}, args, out, draft, active, failure) {
    need(!active.has(def), `recursive-call ${def.name}`);
    active = new Set(active).add(def);
    const inner = new Map(env);
    for (const [i, p] of def.params.entries()) inner.set(p.name ?? p, typeof args[i] === 'object' ? args[i] : {value: args[i] ?? 'Value {}'});
    if (def.k === 'fn' && def.tail) {
      for (const d of def.decls.toSorted((a,b) => plan.order.get(a) - plan.order.get(b))) {
        need(d.k === 'eq', `${syntax(d)} inside function ${def.name} (line ${d.line})`);
        inner.set(d.name, {value: expr(d.e, inner, out, draft, active, failure)});
      }
      return expr(def.tail, inner, out, draft, active, failure);
    }
    if (def.k === 'fn' && !def.stmts) return expr(def.body, inner, out, draft, active, failure);
    const body = [];
    if (def.k === 'action' || (def.k === 'fn' && def.stmts && actionInference(def.stmts).trigger)) {
      out.push('enter_action(mut app.heap)');
    }
    const result = letVar(out, 'Value {}');
    steps(def.stmts ?? def.body, inner, body, active, result, undefined, undefined, draft, failure);
    out.push(`while true ${block([...body, 'break'])}`);
    return result;
  }
  function domain(e) {
    let type = plan.types.get(e);
    while (type?.kind === 'optional') type = type.item;
    return type?.kind;
  }
  // RX's direct probe resolves a named node (including member/index/latest
  // access). Composite expressions have their own collection scope.
  function probeNode(e, env) {
    if (binding(e, env)?.source) return true;
    if (e.k === 'member' || e.k === 'index') return probeNode(e.o, env);
    if (e.k === 'latest') return probeNode(e.e, env);
    return false;
  }
  function expr(e, env, out, draft = false, active = new Set(), failure) {
    const sub = (x, lines = out) => expr(x, env, lines, draft, active, failure);
    const emit = code => letVar(out, code);
    // Optional access guards every following member, call and index of
    // this chain. Evaluate each receiver once and keep arguments lazy.
    if (env.has(e)) return env.get(e).value;
    let guard;
    for (let at = e; at && !env.has(at); at = at.k === 'call' ? at.f : at.o) {
      if (!['member','index','call'].includes(at.k)) break;
      if (at.opt && !env.has(at.o)) guard = at.o;
    }
    if (guard) {
      const value = sub(guard), inner = new Map(env).set(guard,{value}), lines = [];
      lines.push(expr(e,inner,lines,draft,active,failure));
      return emit(`if ${value}.tag is .Missing | .Null { Value {} } else ${block(lines)}`);
    }
    const b = binding(e, env);
    if (b?.source) {
      if (failure) {
        failure.possible = true;
        return emit(`snapshot_read(mut app, ${b.source}, ${draft === true}, ${draft === 'latest'})?`);
      }
      return emit(draft === 'birth' ? `initial_read(mut app, ${b.source})` : draft === 'latest'
        ? `latest_source(mut app, ${b.source})`
        : `fetch(mut app.heap, offset(${b.source}, 0), ${draft})`);
    }
    if (b?.value) return b.value;
    if (b?.expr) return expr(b.expr, b.env, out, draft, active, failure);
    // A checked callback prop can itself be the condition of a guard.
    if (b?.def && ['fn','action'].includes(b.def.k)) return emit('flag(true)');
    if (b?.palette) return emit('theme_values(mut app.heap)');
    switch (e.k) {
      case 'latest': return expr(e.e,env,out,'latest',active,failure);
      case 'pending': {
        // A named standing question has a distinct verdict edge, not an
        // ordinary read of its retained value. Composite/non-question
        // pending expressions keep the existing general probe path.
        const target = binding(e.e,env);
        if (target?.question) return emit(`read_question_verdict(mut app.heap, ${target.source})`);
        if (!probeNode(e.e, env)) {
          const outer = emit('app.heap.probe'), availability = emit('app.heap.availability');
          const error = emit('app.heap.failure'), loading = emit('app.heap.loading'), pending = emit('app.heap.pending_read');
          out.push('app.heap.probe = CompositeProbe { active: true, subscribe: app.heap.tracking }',
            'app.heap.availability = GraphAvailability {}', 'app.heap.failure = Value {}',
            'app.heap.loading = false', 'app.heap.pending_read = false');
          // Collect actual value reads without transferring an ordinary
          // hold or their unavailable/error status to the verdict reader.
          expr(e.e,env,out,draft,active);
          const result = emit('flag(app.heap.probe.pending || app.heap.availability.loading)');
          out.push(`app.heap.probe = ${outer}`, `app.heap.availability = ${availability}`,
            `app.heap.failure = ${error}`, `app.heap.loading = ${loading}`, `app.heap.pending_read = ${pending}`);
          return result;
        }
        const prior = emit('app.heap.pending_read');
        out.push('app.heap.pending_read = false');
        if (failure) {
          // A verdict probe is not an imperative snapshot of its error.
          const priorFailure = emit('app.heap.failure');
          expr(e.e,env,out,draft,active);
          out.push(`app.heap.failure = ${priorFailure}`);
        } else {
          const suppress = emit('app.heap.suppress_sampled');
          // Preserve the existing composite probe's sampled-status scope.
          // Its ordinary dependencies still report their availability; a
          // surrounding peek of the verdict itself still samples absence.
          out.push('if app.heap.tracking { app.heap.suppress_sampled = true }');
          sub(e.e);
          out.push(`app.heap.suppress_sampled = ${suppress}`);
        }
        const test = emit('flag(app.heap.pending_read)');
        out.push(`app.heap.pending_read = ${prior} || app.heap.pending_read`);
        return test;
      }
      case 'catch': {
        need(!e.classes?.length, 'typed catch expression');
        if (failure) {
          const body = [], local = failureScope();
          const value = expr(e.e,env,body,draft,active,local);
          if (!local.possible) { out.push(...body); return value; }
          body.push(value);
          const fallback = [], inner = new Map(env);
          bindFailure(e.name,inner,fallback,'reason');
          fallback.push(expr(e.alt,inner,fallback,draft,active,failure));
          return emit(catchFailure(body,fallback));
        }
        const prior = emit('app.heap.failure');
        const outer = emit('app.heap.availability');
        out.push('app.heap.failure = Value {}', 'app.heap.availability = GraphAvailability {}');
        const value = sub(e.e), local = emit('app.heap.availability');
        const reason = emit(`if app.heap.sampling { ${local}.failure } else { app.heap.failure }`);
        // Catch discharges only the first lexical error of its own body.
        // Pending escapes the catch, and an earlier outer status wins.
        out.push(`app.heap.failure = ${prior}`, `app.heap.availability = ${outer}`,
          `graph_availability(mut app.heap, ${local}.loading, Value {})`);
        const fallback = [], inner = new Map(env);
        if (e.name) {
          const err = letVar(fallback,'allocate(mut app.heap, .Record)');
          fallback.push(`put(mut app.heap, ${err}, ${key('message')}, ${reason})`);
          inner.set(e.name,{value:err});
        }
        fallback.push(expr(e.alt,inner,fallback,draft,active));
        return emit(`if ${reason}.ref_id == 0 { ${value} } else ${block(fallback)}`);
      }
      case 'peek': {
        // Imperative expressions already read without subscriptions.
        if (failure) return sub(e.e);
        const tracking = emit('app.heap.tracking');
        out.push('app.heap.tracking = false');
        const value = sub(e.e);
        out.push(`app.heap.tracking = ${tracking}`);
        return value;
      }
      case 'lit': {
        if (e.v === null) return emit('Value { tag: .Null }');
        if (e.v === undefined) return emit('Value {}');
        if (typeof e.v === 'string' && e.v.isWellFormed()) return emit(`string_value(mut app.heap, ${quote(e.v)})`);
        if (typeof e.v === 'boolean') return emit(`flag(${e.v})`);
        need(typeof e.v === 'number', 'unsupported RX literal');
        const bits = new DataView(new ArrayBuffer(8));
        bits.setFloat64(0, e.v);
        return emit(`number(std.f64.from_bits(0x${bits.getBigUint64(0).toString(16)}u64))`);
      }
      case 'tpl': {
        let s = sub({k:'lit', v:''});
        for (const p of e.parts) s = emit(`plus(mut app.heap, ${s}, ${emit(`to_text(mut app.heap, ${sub(typeof p === 'string' ? {k:'lit',v:p} : p)})`)})`);
        return s;
      }
      case 'arr': case 'rec': {
        const list = e.k === 'arr', obj = emit(`allocate(mut app.heap, .${list ? 'List' : 'Record'})`);
        for (const x of e.items ?? e.fields) {
          const spread = list ? x.k === 'spread' && x.e : x.spread;
          if (spread) out.push(`spread(mut app.heap, ${obj}, ${sub(spread)}, ${!!draft})`);
          else out.push(`put(mut app.heap, ${obj}, ${list ? 0 : key(x.key)}, ${sub(list ? x : x.v)})`);
        }
        return obj;
      }
      case 'index': case 'member': {
        const obj = sub(e.o);
        if (e.k === 'index') {
          const index = sub(e.i);
          if (domain(e.o) === 'record') return emit(`record_item(mut app.heap, ${obj}, ${index}, ${!!draft})`);
          return emit(`index_value(mut app.heap, ${obj}, ${index})`);
        }
        if (e.k === 'member' && e.p === 'length' && domain(e.o) !== 'record')
          return emit(`length(mut app.heap, ${obj})`);
        const at = emit(`member(app.heap, ${obj}, ${key(e.p)})`);
        return emit(`fetch(mut app.heap, ${at}, ${!!draft})`);
      }
      case 'un': {
        const a = sub(e.e);
        need(['!', '-'].includes(e.op), `unary ${e.op}`);
        return emit(e.op === '!' ? `flag(!truth(app.heap, ${a}))` : `number(-numeric(${a}))`);
      }
      case 'if': case 'bin': {
        const a = sub(e.c ?? e.l);
        if (e.k === 'if' || ['&&','||','??'].includes(e.op)) {
          const yes = [], no = [];
          const test = e.op === '??' ? `!(${a}.tag is .Missing || ${a}.tag is .Null)` : `truth(app.heap, ${a})`;
          yes.push(e.t ? sub(e.t, yes) : e.op === '&&' ? sub(e.r, yes) : a);
          no.push(e.f ? sub(e.f, no) : e.op === '&&' ? a : sub(e.r, no));
          return emit(`if ${test} ${block(yes)} else ${block(no)}`);
        }
        const b = sub(e.r);
        if (e.op === '+') return emit(`plus(mut app.heap, ${a}, ${b})`);
        if (['==','!=','===','!=='].includes(e.op)) return emit(`flag(${e.op.startsWith('!') ? '!' : ''}same(app.heap, ${a}, ${b}))`);
        if (['<','<=','>','>='].includes(e.op)) return emit(`flag(!(${a}.tag is .Missing) && !(${b}.tag is .Missing) && !${a}.d.is_nan() && !${b}.d.is_nan() && compare_values(app.heap, ${a}, ${b}) ${e.op} 0)`);
        if (['-','*'].includes(e.op)) return emit(`number(numeric(${a}) ${e.op} numeric(${b}))`);
        need(e.op === '%' || e.op === '/', `binary ${e.op}`);
        return emit(`number(${e.op === '%' ? 'remainder' : 'divide'}(numeric(${a}), numeric(${b})))`);
      }
      case 'call': {
        const callee = binding(e.f, env);
        need(!callee?.host, `synchronous imported host call: ${callee?.host}; use await`);
        // The reader checks optional calls at their definition, including
        // guards. There is no callback body to expand at an omitted site.
        if (callee?.omitted) return emit('Value {}');
        if (callee?.def) return apply(callee, e.args.map(x => sub(x)), out, draft, active, failure);
        const method = e.f.k === 'member', name = method ? e.f.p : e.f.name;
        const [seq, ...args] = method ? [e.f.o,...e.args] : e.args;
        if (!method && name === 'str') return emit(`to_text(mut app.heap, ${sub(seq)})`);
        if (!method && name === 'len') return emit(`length(mut app.heap, ${sub(seq)})`);
        if (domain(seq) === 'string') {
          const value = sub(seq), values = args.map(a => sub(a));
          if (['trim','trimStart','trimEnd'].includes(name))
            return emit(`trim_text(mut app.heap, ${value}, ${name !== 'trimEnd'}, ${name !== 'trimStart'})`);
          if (['toLowerCase','toUpperCase'].includes(name))
            return emit(`change_case(mut app.heap, ${value}, ${name === 'toUpperCase'})`);
          if (['includes','indexOf','lastIndexOf'].includes(name)) {
            const reverse = name === 'lastIndexOf';
            const position = values[1] ? `numeric(${values[1]})` : '0.0';
            const from = reverse ? values[1] ? `if ${position}.is_nan() { std.f64.INFINITY } else { ${position} }` : 'std.f64.INFINITY' : position;
            const index = emit(`text_search(app.heap, ${value}, ${values[0]}, ${from}, ${reverse})`);
            return emit(name === 'includes' ? `flag(${index} >= 0)` : `number(${index}.to_f64())`);
          }
          if (name === 'concat') return values.reduce((a,b) => emit(`plus(mut app.heap, ${a}, ${b})`), value);
          const start = values[0] ? `numeric(${values[0]})` : '0.0';
          const end = values[1] ? `slice_end(${values[1]})` : 'std.f64.INFINITY';
          if (name === 'startsWith' || name === 'endsWith') {
            const pos = name === 'endsWith' ? end : values[1] ? `numeric(${values[1]})` : '0.0';
            return emit(`flag(text_edge(app.heap, ${value}, ${values[0]}, ${pos}, ${name === 'endsWith'}))`);
          }
          if (name === 'at' || name === 'charAt') return emit(`relative_item(mut app.heap, ${value}, ${start}, ${name === 'charAt'})`);
          if (name === 'substring') return emit(`substring(mut app.heap, ${value}, ${start}, ${end})`);
          if (name === 'slice') return emit(`slice_text(mut app.heap, ${value}, ${values[0] ? `numeric(${values[0]})` : '0.0'}, ${values[1] ? `slice_end(${values[1]})` : 'std.f64.INFINITY'})`);
          need(false, `string operation ${name}`);
        }
        const xs = sub(seq);
        if (name === 'at') return emit(`relative_item(mut app.heap, ${xs}, numeric(${sub(args[0])}), false)`);
        if (name === 'join') return emit(`join_list(mut app.heap, ${xs}, ${args.length ? sub(args[0]) : 'Value {}'})`);
        if (method && ['includes','indexOf','lastIndexOf'].includes(name)) {
          const needle = sub(args[0]), reverse = name === 'lastIndexOf';
          const start = args[1] ? `numeric(${sub(args[1])})` : reverse ? 'std.f64.INFINITY' : '0.0';
          return emit(`list_position(mut app.heap, ${xs}, ${needle}, ${start}, ${reverse}, ${name === 'includes'})`);
        }
        // An explicit fold seed is evaluated once, even for an empty list.
        // A separate accumulator local must not alias the binding it came from.
        if (method && name === 'reduce') {
          need(args.length === 2, 'list.reduce requires an explicit initial value');
          const fn = binding(args[0], env);
          need(fn?.def, 'expected reduce callback');
          const acc = emit(sub(args[1])), len = emit(`read_size(mut app.heap, ${xs})`);
          const i = temp(), body = [];
          const item = letVar(body, `fetch(mut app.heap, offset(${xs}, ${i}), ${!!draft})`);
          const v = apply(fn, [acc, item, `number(${i}.to_f64())`, xs], body, draft, active, failure);
          body.push(`${acc} = ${v}`);
          out.push(`for ${i} in 0..${len} ${block(body)}`);
          return acc;
        }
        need(['toSorted','map','flatMap','filter','indexOf','findIndex','some','find','findLast','every','slice','toReversed'].includes(name), `call ${name}`);
        const len = emit(`read_size(mut app.heap, ${xs})`);
        const search = ['indexOf','findIndex','some','every','find','findLast'].includes(name);
        const result = emit(!search ? 'allocate(mut app.heap, .List)' : name === 'some' ? 'flag(false)' : name === 'every' ? 'flag(true)' :
          ['find','findLast'].includes(name) ? 'Value {}' : 'number(-1.0)');
        const step = temp(), body = [];
        const i = ['findLast','toReversed'].includes(name) ? letVar(body,`${len} - 1 - ${step}`) : step;
        const row = letVar(body, `fetch(mut app.heap, offset(${xs}, ${i}), ${!!draft})`);
        let start = '0', end = len;
        if (name === 'toSorted') {
          const fn = args[0] && binding(args[0], env);
          need(fn?.def || !args.length || args[0]?.k === 'lit' && args[0].v === undefined, 'expected sort callback');
          const j = temp(), compare = [], prev = letVar(compare, `fetch(mut app.heap, offset(${result}, ${j}-1), false)`);
          compare.push(`if ${row}.tag is .Missing { break }`, `if ${prev}.tag is .Missing { ${j} -= 1; continue }`);
          const greater = fn ? `${apply(fn, [prev,row], compare, draft, active, failure)}.d > 0.0`
            : `lexical_order(mut app.heap, ${prev}, ${row}) > 0`;
          compare.push(`if !(${greater}) { break }`, `${j} -= 1`);
          body.push(`let ${j} = ${i}`, `while ${j} > 0 ${block(compare)}`,
            `app.heap.objects[${result}.ref_id].fields.insert(${j}, Cell { value: ${row}, next: ${row} }) catch { std.NotFound => { assert false } }`);
        } else if (name === 'slice' || name === 'toReversed') {
          const bounds = args.map((x,i) => emit(`bound(${i ? 'slice_end' : 'numeric'}(${sub(x)}), ${len})`));
          start = bounds[0] ?? start;
          end = bounds[1] ?? end;
          body.push(`put(mut app.heap, ${result}, 0, ${row})`);
        } else {
          const fn = binding(args[0], env);
          need(fn?.def, `expected ${name} callback`);
          const v = apply(fn, [row, `number(${i}.to_f64())`, xs], body, draft, active, failure);
          if (name === 'every') body.push(`if !truth(app.heap, ${v}) { ${result} = flag(false); break }`);
          else if (search) body.push(`if truth(app.heap, ${v}) { ${result} = ${name === 'some' ? 'flag(true)' : ['find','findLast'].includes(name) ? row : `number(${i}.to_f64())`}; break }`);
          else if (name === 'filter') body.push(`if truth(app.heap, ${v}) { put(mut app.heap, ${result}, 0, ${row}) }`);
          // Flatten one level of list results. A scalar (including a record
          // or missing value) occupies one slot; nested lists stay nested.
          else if (name === 'flatMap') body.push(`if ${v}.tag is .List { spread(mut app.heap, ${result}, ${v}, ${!!draft}) } else { put(mut app.heap, ${result}, 0, ${v}) }`);
          else body.push(`put(mut app.heap, ${result}, 0, ${v})`);
        }
        out.push(`for ${step} in ${start}..${end} ${block(body)}`);
        return result;
      }
      default: need(false, `unsupported expression: ${syntax(e)}`);
    }
  }
  // Capture values, including handles to sources, never row indices or
  // pointers into the current render. Closure environments may be cyclic.
  function captures(snapshotRows) {
    const saved = new Map(), scopes = new Map(), rows = new Map();
    const save = value => {
      if (!saved.has(value)) saved.set(value, saved.size);
      return `request.saved[${saved.get(value)}]`;
    };
    function scope(env) {
      if (!env || scopes.has(env)) return scopes.get(env);
      const result = new Map();
      scopes.set(env,result);
      for (const [name,x] of env) {
        const copy = {};
        for (const k of Object.keys(x)) {
          if (k === 'source' && x.rowItem && snapshotRows) {
            // A suspended action or owned effect captures the current row
            // value, just as an unkeyed loop does. Only retained memo
            // callbacks keep the generator-owned item source handle.
            Object.defineProperty(copy,'value',{enumerable:true,get:()=>{
              if (!rows.has(x.source)) rows.set(x.source,letVar(snapshotRows,`fetch(mut app.heap, offset(${x.source}, 0), false)`));
              return save(rows.get(x.source));
            }});
          } else if (k === 'rowItem' && snapshotRows) continue;
          else if (k === 'source' || k === 'value') Object.defineProperty(copy,k,{enumerable:true,get:()=>save(x[k])});
          else if (k === 'props' || k === 'env') copy[k] = scope(x[k]);
          else if (k === 'question' && x[k]) copy[k] = {...x[k],env:scope(x[k].env)};
          else copy[k] = x[k];
        }
        result.set(name, copy);
      }
      return result;
    }
    const frame = f => f && ({...f,env:scope(f.env),tail:frame(f.tail),error:frame(f.error)});
    return {saved,scope,frame};
  }
  function callback(def, env) {
    const before = [], {saved,scope} = captures(before), body = [];
    const inner = scope(env), failure = failureScope();
    if (def.k === 'effect') steps(def.body, inner, body, new Set(), 'cleanup', undefined, undefined, false, failure);
    else apply({def,env:inner}, [], body, false, new Set(), failure);
    const site = jobs.push(`${jobs.length+1} => ${block(boundary(body,failure))}`);
    const code = `Callback { site: ${site}, saved: [${[...saved.keys()].join(', ')}] }`;
    return before.length ? block([...before,code]) : code;
  }
  function memo(e, env) {
    const {saved,scope} = captures(), body = [];
    body.push(expr(e,scope(env),body,'latest'));
    const site = memos.push(`${memos.length+1} => ${block(body)}`);
    return `Callback { site: ${site}, saved: [${[...saved.keys()].join(', ')}] }`;
  }
  function suspend(s, rest, env, out, active, tail, error, failure) {
    const call = s.e.e, target = call.k === 'call' && binding(call.f,env), host = target?.host;
    need(host, 'action await expects an imported host call');
    need(!s.e.stream && target.mode !== 'stream', 'await-stream: action and plain await on AsyncIterable are unsupported');
    const args = call.args.map(a=>expr(a,env,out,false,active,failure));
    const {saved,scope,frame} = captures(out);
    const yes = [], no = [], inner = new Map(scope(env));
    if (s.k === 'let') inner.set(s.name, {value:'answer'});
    else need(s.k === 'expr', `await in ${syntax(s)}`);
    const resumed = failureScope();
    function resume(f, lines) {
      if (!f) return;
      const body = [], local = failureScope();
      steps(f.stmts,new Map(f.env),body,active,'returned',f.tail,f.error,false,local);
      if (f.error && local.possible) {
        const handler = [], caught = {...f.error,env:new Map(f.error.env)};
        bindFailure(caught.name,caught.env,handler,'reason');
        resume(caught,handler);
        // Its continuation is the catch's tail, not the protected body's
        // normal tail. Leave this resumed run after that path.
        handler.push('break');
        lines.push(catchFailure(body,handler));
      } else {
        if (local.possible) resumed.possible = true;
        lines.push(...body);
      }
      resume(f.tail,lines);
    }
    resume({stmts:rest,env:inner,tail:frame(tail),error:frame(error)},yes);
    if (error) {
      const caught = frame(error);
      caught.env = new Map(caught.env);
      bindFailure(caught.name,caught.env,no,'answer');
      resume(caught,no);
    }
    const site = continuations.length + 1;
    continuations.push(`${site} => ${block(boundary([`if ok ${block(yes)} else ${block(no)}`],resumed))}`);
    out.push(`suspend_action(mut app, ${site}, ${quote(host)}, [${args.join(', ')}], [${[...saved.keys()].join(', ')}])`, 'break');
  }
  function steps(stmts, env, out, active, result, tail, error, draft = false, failure) {
    const sub = e => expr(e, env, out, draft, active, failure);
    for (const [index,s] of stmts.entries()) {
      const after = () => ({stmts:stmts.slice(index+1),env:new Map(env),tail,error});
      if (s.e?.k === 'await') {
        suspend(s,stmts.slice(index+1),env,out,active,tail,error,failure);
        break;
      }
      if (s.k === 'try') {
        need(!s.fin && !s.catchClasses, 'typed catch or finally');
        const next = after();
        const caught = s.handler ? {stmts:s.handler,name:s.catchName,env:new Map(env),tail:next,error} : error;
        if (failure && s.handler) {
          const body = [], local = failureScope();
          steps(s.body,new Map(env),body,active,result,next,caught,draft,local);
          if (local.possible) {
            const handler = [], inner = new Map(env);
            bindFailure(s.catchName,inner,handler,'reason');
            steps(s.handler,inner,handler,active,result,next,error,draft,failure);
            out.push(catchFailure(body,handler));
          } else out.push(...body);
        } else steps(s.body,new Map(env),out,active,result,next,caught,draft,failure);
      } else if (s.k === 'refresh') {
        const b = env.get(s.name);
        need(b?.question, `refresh ${s.name}`);
        ask(b.question.e,b.question.env,b.source,out);
      } else if (s.k === 'let') env.set(s.name, {value: sub(s.e)});
      else if (s.k === 'expr') sub(s.e);
      else if (s.k === 'action') apply({def:{...s,params:[]},env}, [], out, false, active, failure);
      else if (s.k === 'return' && result === 'cleanup') {
        if (s.e) {
          const fn = binding(s.e,env);
          need(fn?.def && !fn.def.params.length, 'effect cleanup must be a zero-argument function');
          out.push(`cleanup = ${callback(fn.def,fn.env)}`);
        }
        out.push('break'); break;
      } else if (s.k === 'return') { if (s.e) out.push(`${result} = ${sub(s.e)}`); out.push('break'); break; }
      else if (s.k === 'sif') {
        const yes = [], no = [], condition = sub(s.c);
        steps(s.t, new Map(env), yes, active, result, after(), error, draft, failure);
        steps(s.f, new Map(env), no, active, result, after(), error, draft, failure);
        out.push(`if truth(app.heap, ${condition}) ${block(yes)} else ${block(no)}`);
      } else if (s.k === 'write' || s.k === 'optimistic') {
        const root = env.get(s.target.name)?.source;
        need(root, `write target ${s.target.name}`);
        let place = `offset(${root}, 0)`;
        for (const part of s.target.path) {
          out.push(`adopt_place(mut app.heap, ${place})`);
          const obj = letVar(out, `fetch(mut app.heap, ${place}, true)`);
          place = letVar(out, typeof part === 'string' ? `member(app.heap, ${obj}, ${key(part)})` : `index_place(${obj}, ${sub(part)})`);
        }
        const guess = s.k === 'optimistic';
        const previous = guess ? `preview(app.heap, ${place})` : `fetch(mut app.heap, ${place}, true)`;
        const value = s.e.k === 'fn' ? apply(binding(s.e, env), [letVar(out, previous)], out, false, active, failure) : sub(s.e);
        out.push(`stage(mut app.heap, ${place}, ${value}, ${guess})`);
      } else need(false, `unsupported statement: ${syntax(s)}`);
    }
  }
  function ask(e,env,target,out,change = 0,dependency = false) {
    const call = e.e, producer = call.k === 'call' && binding(call.f,env), host = producer?.host;
    need(host, e.stream ? 'await-stream requires a direct imported AsyncIterable' : 'await expects an imported host call');
    need(e.stream ? producer.mode === 'stream' : producer.mode !== 'stream',
      e.stream ? 'await-stream requires imported AsyncIterable' : 'plain await of AsyncIterable is unsupported; use standing await*');
    out.push('app.heap.tracking = true');
    const args = call.args.map(a=>expr(a,env,out,true));
    out.push('app.heap.tracking = false', `${e.stream ? 'ask_stream' : 'ask'}(mut app, ${target}, ${quote(host)}, [${args.join(', ')}], ${change}, ${dependency})`);
  }
  return {expr, key, fields, ask, continuations, callback, jobs, memos, memo, invoke(e, env, out, kind) {
    const fn = binding(e, env);
    need(fn?.def, 'expected native event callback');
    const args = kind === 'Field' ? [letVar(out, 'string_value(mut app.heap, std.text.from_utf8_lossy(bytes.view_of()[event.value.at..event.value.at+event.value.len]))')]
      : kind === 'Checked' ? ['flag(event.checked)']
      : kind === 'Drop' ? [letVar(out, 'unit_string(mut app.heap, move payload)')] : [];
    const body = [], failure = failureScope();
    apply(fn, args, body, false, new Set(), failure);
    out.push(...boundary(body,failure));
  }};
}
