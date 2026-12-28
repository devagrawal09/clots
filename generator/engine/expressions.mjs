export class Unsupported extends Error { name = 'Unsupported'; }
export function need(ok, what) {
  if (!ok) throw new Unsupported(`clots: ${what}`);
}
export const block = lines => `{\n${lines.join('\n').split('\n').map(x => '    ' + x).join('\n')}\n}`;
export const quote = s => '"' + s.replace(/["\\$\x00-\x1f]/gu, c => c === '$' ? '$$' : `\\u{${c.codePointAt(0).toString(16)}}`) + '"';

// Caller expressions and closures retain the scope in which they were passed.
export function binding(e, env) {
  if (e.k === 'id') return env.get(e.name);
  if (e.k === 'member') return binding(e.o, env)?.props?.get(e.p);
  if (e.k === 'fn') return {def: e, env};
}

// Emit straight-line temporaries to preserve evaluation order and avoid a
// mutable borrow of the arena spanning another expression.
export function emitter(plan) {
  let serial = 0;
  const temp = () => `v${++serial}`;
  const fields = new Map();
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
    for (const [i, p] of def.params.entries()) inner.set(p.name ?? p, {value: args[i] ?? 'Value {}'});
    if (def.k === 'fn' && def.tail) {
      for (const d of def.decls.toSorted((a,b) => plan.order.get(a) - plan.order.get(b))) {
        need(d.k === 'eq', `fn declaration ${d.k}`);
        inner.set(d.name, {value: expr(d.e, inner, out, draft, active)});
      }
      return expr(def.tail, inner, out, draft, active);
    }
    if (def.k === 'fn' && !def.stmts) return expr(def.body, inner, out, draft, active);
    const body = [];
    steps(def.stmts ?? def.body, inner, body, active);
    out.push(`while true ${block([...body, 'break'])}`);
    return 'Value {}';
  }
  function expr(e, env, out, draft = false, active = new Set()) {
    const sub = (x, lines = out) => expr(x, env, lines, draft, active);
    const emit = code => letVar(out, code);
    const b = binding(e, env);
    if (b?.source) return emit(`fetch(mut app.heap, offset(${b.source}, 0), ${draft})`);
    if (b?.value) return b.value;
    if (b?.expr) return expr(b.expr, b.env, out, draft, active);
    switch (e.k) {
      case 'lit': {
        if (e.v == null) return emit('Value {}');
        if (typeof e.v === 'string' && e.v.isWellFormed()) return emit(`string_value(mut app.heap, ${quote(e.v)})`);
        if (typeof e.v === 'boolean') return emit(`flag(${e.v})`);
        need(Number.isSafeInteger(e.v), 'expected a safe integer');
        return emit(`number(${e.v}i64)`);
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
        if (e.k === 'member' && e.p === 'length' && plan.types.get(e.o)?.kind !== 'record')
          return emit(`length(app.heap, ${obj})`);
        const at = emit(e.k === 'index' ? `offset(${obj}, ${sub(e.i)}.n.to_u64())` : `member(app.heap, ${obj}, ${key(e.p)})`);
        return emit(`fetch(mut app.heap, ${at}, ${draft})`);
      }
      case 'un': {
        const a = sub(e.e);
        need(['!', '-'].includes(e.op), `unary ${e.op}`);
        return emit(e.op === '!' ? `flag(!truth(app.heap, ${a}))` : `number(-${a}.n)`);
      }
      case 'if': case 'bin': {
        const a = sub(e.c ?? e.l);
        if (e.k === 'if' || ['&&','||','??'].includes(e.op)) {
          const yes = [], no = [];
          const test = e.op === '??' ? `!(${a}.tag is .Missing)` : `truth(app.heap, ${a})`;
          yes.push(e.t ? sub(e.t, yes) : e.op === '&&' ? sub(e.r, yes) : a);
          no.push(e.f ? sub(e.f, no) : e.op === '&&' ? a : sub(e.r, no));
          return emit(`if ${test} ${block(yes)} else ${block(no)}`);
        }
        const b = sub(e.r);
        if (e.op === '+') return emit(`plus(mut app.heap, ${a}, ${b})`);
        if (['==','!=','===','!=='].includes(e.op)) return emit(`flag(${e.op.startsWith('!') ? '!' : ''}same(app.heap, ${a}, ${b}))`);
        if (['<','<=','>','>='].includes(e.op)) return emit(`flag(compare_values(app.heap, ${a}, ${b}) ${e.op} 0)`);
        need(['-','*','%'].includes(e.op), `binary ${e.op}`);
        return emit(`number(${a}.n ${e.op} ${b}.n)`);
      }
      case 'call': {
        const callee = binding(e.f, env);
        if (callee?.def) return apply(callee, e.args.map(x => sub(x)), out, draft, active);
        const method = e.f.k === 'member', name = method ? e.f.p : e.f.name;
        const [seq, ...args] = method ? [e.f.o,...e.args] : e.args;
        if (!method && name === 'str') return emit(`to_text(mut app.heap, ${sub(seq)})`);
        if (!method && name === 'len') return emit(`length(app.heap, ${sub(seq)})`);
        need(['map','filter','indexOf','findIndex','some','find','slice'].includes(name), `call ${name}`);
        const xs = sub(seq), len = emit(`size(app.heap, ${xs})`);
        const search = ['indexOf','findIndex','some','find'].includes(name);
        const result = emit(search ? name === 'some' ? 'flag(false)' : name === 'find' ? 'Value {}' : 'number(-1i64)' : 'allocate(mut app.heap, .List)');
        const i = temp(), body = [], row = letVar(body, `fetch(mut app.heap, offset(${xs}, ${i}), ${draft})`);
        let start = '0', end = len;
        if (name === 'slice') {
          const bounds = args.map(x => emit(`bound(${sub(x)}.n, ${len})`));
          start = bounds[0] ?? start;
          end = bounds[1] ?? end;
          body.push(`put(mut app.heap, ${result}, 0, ${row})`);
        } else {
          const fn = binding(args[0], env);
          need(fn?.def, `expected ${name} callback`);
          const v = apply(fn, [row, `number(${i}.to_i64())`], body, draft, active);
          if (search) body.push(`if truth(app.heap, ${v}) { ${result} = ${name === 'some' ? 'flag(true)' : name === 'find' ? row : `number(${i}.to_i64())`}; break }`);
          else if (name === 'filter') body.push(`if truth(app.heap, ${v}) { put(mut app.heap, ${result}, 0, ${row}) }`);
          else body.push(`put(mut app.heap, ${result}, 0, ${v})`);
        }
        out.push(`for ${i} in ${start}..${end} ${block(body)}`);
        return result;
      }
      default: need(false, `expression ${e.k} ${e.name ?? ''}`);
    }
  }
  function steps(stmts, env, out, active) {
    const sub = e => expr(e, env, out, false, active);
    for (const s of stmts) {
      if (s.k === 'let') env.set(s.name, {value: sub(s.e)});
      else if (s.k === 'expr') sub(s.e);
      else if (s.k === 'action') apply({def:{...s,params:[]},env}, [], out, false, active);
      else if (s.k === 'return') { if (s.e) sub(s.e); out.push('break'); break; }
      else if (s.k === 'sif') {
        const yes = [], no = [], condition = sub(s.c);
        steps(s.t, new Map(env), yes, active);
        steps(s.f, new Map(env), no, active);
        out.push(`if truth(app.heap, ${condition}) ${block(yes)} else ${block(no)}`);
      } else if (s.k === 'write') {
        const root = env.get(s.target.name)?.source;
        need(root, `write target ${s.target.name}`);
        let place = `offset(${root}, 0)`;
        for (const part of s.target.path) {
          const obj = letVar(out, `fetch(mut app.heap, ${place}, true)`);
          place = letVar(out, typeof part === 'string' ? `member(app.heap, ${obj}, ${key(part)})` : `offset(${obj}, ${sub(part)}.n.to_u64())`);
        }
        const value = s.e.k === 'fn' ? apply(binding(s.e, env), [letVar(out, `fetch(mut app.heap, ${place}, true)`)], out, true, active) : sub(s.e);
        out.push(`stage(mut app.heap, ${place}, ${value})`);
      } else need(false, `statement ${s.k}`);
    }
  }
  return {expr, key, invoke(e, env, out) {
    const fn = binding(e, env);
    need(fn?.def, 'expected event callback');
    apply(fn, [], out, false, new Set());
  }};
}
