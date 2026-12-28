export class Unsupported extends Error { name = 'Unsupported'; }
export function need(ok, what) {
  if (!ok) throw new Unsupported(`clots: ${what}`);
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
  const continuations = [];
  function key(name) {
    if (!fields.has(name)) fields.set(name, fields.size + 1);
    return fields.get(name);
  }
  const letVar = (out, code) => {
    const id = temp();
    out.push(`let ${id} = ${code}`);
    return id;
  };
  function apply({def, env}, args, out, draft, active) {
    need(!active.has(def), `recursive-call ${def.name}`);
    active = new Set(active).add(def);
    const inner = new Map(env);
    for (const [i, p] of def.params.entries()) inner.set(p.name ?? p, typeof args[i] === 'object' ? args[i] : {value: args[i] ?? 'Value {}'});
    if (def.k === 'fn' && def.tail) {
      for (const d of def.decls.toSorted((a,b) => plan.order.get(a) - plan.order.get(b))) {
        need(d.k === 'eq', `fn declaration ${d.k}`);
        inner.set(d.name, {value: expr(d.e, inner, out, draft, active)});
      }
      return expr(def.tail, inner, out, draft, active);
    }
    if (def.k === 'fn' && !def.stmts) return expr(def.body, inner, out, draft, active);
    const body = [];
    const result = letVar(out, 'Value {}');
    steps(def.stmts ?? def.body, inner, body, active, result);
    const parent = def.k === 'action' && letVar(out, 'app.heap.current');
    if (parent) out.push('begin_change(mut app.heap)');
    out.push(`while true ${block([...body, 'break'])}`);
    if (parent) out.push(`app.heap.current = ${parent}`);
    return result;
  }
  function expr(e, env, out, draft = false, active = new Set()) {
    const sub = (x, lines = out) => expr(x, env, lines, draft, active);
    const emit = code => letVar(out, code);
    const b = binding(e, env);
    if (b?.source) return emit(`fetch(mut app.heap, offset(${b.source}, 0), ${draft})`);
    if (b?.value) return b.value;
    if (b?.expr) return expr(b.expr, b.env, out, draft, active);
    // A checked callback prop can itself be the condition of a guard.
    if (b?.def && ['fn','action'].includes(b.def.k)) return emit('flag(true)');
    if (b?.palette) return emit('theme_values(mut app.heap)');
    switch (e.k) {
      case 'latest': return expr(e.e,env,out,true,active);
      case 'pending': {
        const prior = emit('app.heap.pending_read');
        out.push('app.heap.pending_read = false');
        sub(e.e);
        const test = emit('flag(app.heap.pending_read)');
        out.push(`app.heap.pending_read = ${prior} || app.heap.pending_read`);
        return test;
      }
      case 'peek': {
        const tracking = emit('app.heap.tracking');
        out.push('app.heap.tracking = false');
        const value = sub(e.e);
        out.push(`app.heap.tracking = ${tracking}`);
        return value;
      }
      case 'status': {
        const tests = e.sources.map(source => `fetch(mut app.heap, offset(${source}, 1), false).d ${e.kind === 'loading' ? '>' : '<'} 0.0`);
        return emit(`flag(${tests.join(' || ') || 'false'})`);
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
        for (const p of e.parts) s = emit(`plus(mut app.heap, ${s}, ${sub(typeof p === 'string' ? {k:'lit',v:p} : p)})`);
        return s;
      }
      case 'arr': case 'rec': {
        const list = e.k === 'arr', obj = emit(`allocate(mut app.heap, .${list ? 'List' : 'Record'})`);
        for (const x of e.items ?? e.fields) {
          const spread = list ? x.k === 'spread' && x.e : x.spread;
          if (spread) out.push(`spread(mut app.heap, ${obj}, ${sub(spread)}, ${draft})`);
          else out.push(`put(mut app.heap, ${obj}, ${list ? 0 : key(x.key)}, ${sub(list ? x : x.v)})`);
        }
        return obj;
      }
      case 'index': case 'member': {
        const obj = sub(e.o);
        if (e.k === 'index') return emit(`index_value(mut app.heap, ${obj}, ${sub(e.i)})`);
        if (e.k === 'member' && e.p === 'length' && plan.types.get(e.o)?.kind !== 'record')
          return emit(`length(mut app.heap, ${obj})`);
        const at = emit(`member(app.heap, ${obj}, ${key(e.p)})`);
        return emit(`fetch(mut app.heap, ${at}, ${draft})`);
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
        if (['<','<=','>','>='].includes(e.op)) return emit(`flag(!${a}.d.is_nan() && !${b}.d.is_nan() && compare_values(app.heap, ${a}, ${b}) ${e.op} 0)`);
        if (['-','*'].includes(e.op)) return emit(`number(numeric(${a}) ${e.op} numeric(${b}))`);
        need(e.op === '%' || e.op === '/', `binary ${e.op}`);
        return emit(`number(${e.op === '%' ? 'remainder' : 'divide'}(numeric(${a}), numeric(${b})))`);
      }
      case 'call': {
        // Native submission has no browser navigation default to cancel.
        if (e.f.k === 'member' && e.f.p === 'preventDefault' && binding(e.f.o,env)?.event) return emit('Value {}');
        const callee = binding(e.f, env);
        // The reader checks optional calls at their definition, including
        // guards. There is no callback body to expand at an omitted site.
        if (callee?.omitted) return emit('Value {}');
        if (callee?.def) return apply(callee, e.args.map(x => sub(x)), out, draft, active);
        const method = e.f.k === 'member', name = method ? e.f.p : e.f.name;
        const [seq, ...args] = method ? [e.f.o,...e.args] : e.args;
        if (!method && name === 'str') return emit(`to_text(mut app.heap, ${sub(seq)})`);
        if (!method && name === 'len') return emit(`length(mut app.heap, ${sub(seq)})`);
        if (name === 'trim') return emit(`string_value(mut app.heap, std.text.trim(display(app.heap, ${sub(seq)})))`);
        if (name === 'toLowerCase') return emit(`lower_text(mut app.heap, ${sub(seq)})`);
        if (name === 'includes' && plan.types.get(seq)?.kind === 'string')
          return emit(`flag(std.text.contains(display(app.heap, ${sub(seq)}), display(app.heap, ${sub(args[0])})))`);
        if (name === 'slice' && plan.types.get(seq)?.kind === 'string') {
          const value = sub(seq), bounds = args.map(x => `${sub(x)}.d`);
          return emit(`slice_text(mut app.heap, ${value}, ${bounds[0] ?? '0.0'}, ${bounds[1] ?? 'std.f64.INFINITY'})`);
        }
        need(['toSorted','map','filter','indexOf','findIndex','some','find','slice'].includes(name), `call ${name}`);
        const xs = sub(seq), len = emit(`read_size(mut app.heap, ${xs})`);
        const search = ['indexOf','findIndex','some','find'].includes(name);
        const result = emit(search ? name === 'some' ? 'flag(false)' : name === 'find' ? 'Value {}' : 'number(-1.0)' : 'allocate(mut app.heap, .List)');
        const i = temp(), body = [], row = letVar(body, `fetch(mut app.heap, offset(${xs}, ${i}), ${draft})`);
        let start = '0', end = len;
        if (name === 'toSorted') {
          const fn = binding(args[0], env);
          need(fn?.def, 'expected sort callback');
          const j = temp(), compare = [], prev = letVar(compare, `fetch(mut app.heap, offset(${result}, ${j}-1), false)`);
          const order = apply(fn, [prev,row], compare, draft, active);
          compare.push(`if !(${order}.d > 0.0) { break }`, `${j} -= 1`);
          body.push(`let ${j} = ${i}`, `while ${j} > 0 ${block(compare)}`,
            `app.heap.objects[${result}.ref_id].fields.insert(${j}, Cell { value: ${row}, next: ${row} }) catch { std.NotFound => { assert false } }`);
        } else if (name === 'slice') {
          const bounds = args.map(x => emit(`bound(${sub(x)}.d, ${len})`));
          start = bounds[0] ?? start;
          end = bounds[1] ?? end;
          body.push(`put(mut app.heap, ${result}, 0, ${row})`);
        } else {
          const fn = binding(args[0], env);
          need(fn?.def, `expected ${name} callback`);
          const v = apply(fn, [row, `number(${i}.to_f64())`], body, draft, active);
          if (search) body.push(`if truth(app.heap, ${v}) { ${result} = ${name === 'some' ? 'flag(true)' : name === 'find' ? row : `number(${i}.to_f64())`}; break }`);
          else if (name === 'filter') body.push(`if truth(app.heap, ${v}) { put(mut app.heap, ${result}, 0, ${row}) }`);
          else body.push(`put(mut app.heap, ${result}, 0, ${v})`);
        }
        out.push(`for ${i} in ${start}..${end} ${block(body)}`);
        return result;
      }
      default: need(false, `expression ${e.k} ${e.name ?? ''}`);
    }
  }
  // Capture values, including handles to sources, never row indices or
  // pointers into the current render. Closure environments may be cyclic.
  function captures() {
    const saved = new Map(), scopes = new Map();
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
          if (k === 'source' || k === 'value') Object.defineProperty(copy,k,{enumerable:true,get:()=>save(x[k])});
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
  function suspend(s, rest, env, out, active, tail, error) {
    const call = s.e.e, host = call.k === 'call' && binding(call.f,env)?.host;
    need(host, 'action await expects an imported host call');
    const args = call.args.map(a=>expr(a,env,out));
    const {saved,scope,frame} = captures();
    const yes = [], no = [], inner = new Map(scope(env));
    if (s.k === 'let') inner.set(s.name, {value:'answer'});
    else need(s.k === 'expr', `await in ${s.k}`);
    function resume(f, lines) {
      for (; f; f = f.tail) steps(f.stmts,new Map(f.env),lines,active,'returned',f.tail,f.error);
    }
    resume({stmts:rest,env:inner,tail:frame(tail),error:frame(error)},yes);
    if (error) {
      const caught = frame(error);
      caught.env = new Map(caught.env);
      if (caught.name) caught.env.set(caught.name,{value:'answer'});
      resume(caught,no);
    }
    const site = continuations.length + 1;
    continuations.push(`${site} => ${block([`if ok ${block(yes)} else ${block(no)}`])}`);
    out.push(`suspend_action(mut app, ${site}, ${quote(host)}, [${args.join(', ')}], [${[...saved.keys()].join(', ')}])`, 'break');
  }
  function steps(stmts, env, out, active, result, tail, error) {
    const sub = e => expr(e, env, out, false, active);
    for (const [index,s] of stmts.entries()) {
      const after = () => ({stmts:stmts.slice(index+1),env:new Map(env),tail,error});
      if (s.e?.k === 'await') {
        suspend(s,stmts.slice(index+1),env,out,active,tail,error);
        break;
      }
      if (s.k === 'try') {
        need(!s.fin && !s.catchClasses, 'typed catch or finally');
        const next = after();
        const caught = s.handler ? {stmts:s.handler,name:s.catchName,env:new Map(env),tail:next,error} : error;
        steps(s.body,new Map(env),out,active,result,next,caught);
      } else if (s.k === 'refresh') {
        const b = env.get(s.name);
        need(b?.question, `refresh ${s.name}`);
        ask(b.question.e,b.question.env,b.source,out);
      } else if (s.k === 'let') env.set(s.name, {value: sub(s.e)});
      else if (s.k === 'expr') sub(s.e);
      else if (s.k === 'action') apply({def:{...s,params:[]},env}, [], out, false, active);
      else if (s.k === 'return') { if (s.e) out.push(`${result} = ${sub(s.e)}`); out.push('break'); break; }
      else if (s.k === 'sif') {
        const yes = [], no = [], condition = sub(s.c);
        steps(s.t, new Map(env), yes, active, result, after(), error);
        steps(s.f, new Map(env), no, active, result, after(), error);
        out.push(`if truth(app.heap, ${condition}) ${block(yes)} else ${block(no)}`);
      } else if (s.k === 'write' || s.k === 'optimistic') {
        const root = env.get(s.target.name)?.source;
        need(root, `write target ${s.target.name}`);
        let place = `offset(${root}, 0)`;
        for (const part of s.target.path) {
          const obj = letVar(out, `fetch(mut app.heap, ${place}, true)`);
          place = letVar(out, typeof part === 'string' ? `member(app.heap, ${obj}, ${key(part)})` : `offset(${obj}, ${sub(part)}.d.to_u64())`);
        }
        const guess = s.k === 'optimistic';
        const previous = guess ? `preview(app.heap, ${place})` : `fetch(mut app.heap, ${place}, true)`;
        const value = s.e.k === 'fn' ? apply(binding(s.e, env), [letVar(out, previous)], out, false, active) : sub(s.e);
        out.push(`stage(mut app.heap, ${place}, ${value}, ${guess})`);
      } else need(false, `statement ${s.k}`);
    }
  }
  function ask(e,env,target,out,change = 0) {
    const call = e.e, host = call.k === 'call' && binding(call.f,env)?.host;
    need(host, 'await expects an imported host call');
    out.push('app.heap.tracking = true');
    const args = call.args.map(a=>expr(a,env,out,true));
    out.push('app.heap.tracking = false', `ask(mut app, ${target}, ${quote(host)}, [${args.join(', ')}], ${change})`);
  }
  return {expr, key, ask, continuations, invoke(e, env, out) {
    const fn = binding(e, env);
    need(fn?.def, 'expected event callback');
    const args = [];
    if (fn.def.params.length) {
      const target = letVar(out, 'allocate(mut app.heap, .Record)');
      const input = letVar(out, 'string_value(mut app.heap, std.text.from_utf8_lossy(bytes.view_of()[event.value.at..event.value.at+event.value.len]))');
      out.push(`put(mut app.heap, ${target}, ${key('value')}, ${input})`,
        `put(mut app.heap, ${target}, ${key('checked')}, flag(event.checked))`);
      const record = letVar(out,'allocate(mut app.heap, .Record)');
      for (const name of ['target','currentTarget']) out.push(`put(mut app.heap, ${record}, ${key(name)}, ${target})`);
      args.push({value:record,event:true});
    }
    apply(fn, args, out, false, new Set());
  }};
}
