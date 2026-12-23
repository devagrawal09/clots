// A draft block (`xs := d => { d.push(x) }`) lowered to row steps.
// Only the statement shapes listed in that note are read; anything else is refused by name.
import type { Expr, Stmt } from '../tsx/rx/ast.ts';
import type { Expression, RowPlace, RowRef, Step } from './resolve-v2.ts';

type ListStep = Extract<Step, { op: `list${string}` }>;
export const LIST_OPS = ['listInsert', 'listRemove', 'listMove', 'listReplace', 'listEdit'] as const;
export type { ListStep };
export const isListStep = (s: { op: string }): s is ListStep => (LIST_OPS as readonly string[]).includes(s.op);

type Locals = Map<string, Expression | undefined>;
type Fn = Extract<Expr, { k: 'fn' }>;
/** What the resolver lends: its expression builder (which checks every read), a `let` step for an authored local, a
 *  fresh plan-only name, and whether a name is already a resolved symbol. */
export type DraftHost = {
  expression(e: Expr, locals: Locals): Expression;
  letStep(name: string, value: Expr, locals: Locals): Step;
  fresh(prefix: string): string;
  resolved(name: string): boolean;
  warn(message: string): void;
};
/** A list step before the resolver adds the target (`source`, `path`) and the `inSetter` marker. */
export type Lowered = Step | (ListStep extends infer S ? S extends ListStep ? Omit<S, 'source' | 'path' | 'inSetter'> : never : never);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function mentions(node: unknown, name: string): boolean {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(x => mentions(x, name));
  const n = node as { k?: string; name?: string };
  if (n.k === 'id' && n.name === name) return true;
  return Object.values(node).some(x => mentions(x, name));
}
function replace<T>(node: T, match: (e: Expr) => boolean, by: Expr): T {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map(x => replace(x, match, by)) as T;
  if ('k' in node && match(node as unknown as Expr)) return by as unknown as T;
  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, replace(v, match, by)])) as T;
}
const literal = (e: Expr | undefined, v: number) => e?.k === 'lit' && e.v === v;
const minusOne = (e: Expr) => e.k === 'un' && e.op === '-' && literal(e.e, 1);
const show = (e: Expr): string => {
  switch (e.k) {
    case 'id': return e.name;
    case 'lit': return JSON.stringify(e.v);
    case 'member': return show(e.o) + '.' + e.p;
    case 'index': return show(e.o) + '[…]';
    case 'call': return show(e.f) + '(…)';
    default: return e.k;
  }
};

export const UNGUARDED = 'an unguarded findIndex: when no row has the key the index is -1, which addresses the last row ' +
  '(JavaScript); write `let i = d.findIndex(…); if (i >= 0) { … }` so a missing key changes nothing';

/** The steps of `target := d => { … }`. Refuses any statement outside the supported ones by name. */
export function lowerDraft(fn: Fn, outer: Locals, host: DraftHost): Lowered[] {
  if (!fn.stmts) throw new Error('functional plain writes are outside plan v2');
  if (fn.params.length !== 1) throw new Error('a draft block takes the draft as its one parameter');
  const D = fn.params[0];
  if (host.resolved(D) || outer.has(D)) throw new Error('a draft parameter shadows a resolved name: ' + D);
  const outside = (what: string): never => { throw new Error('draft block statement is outside the list operations: ' + what); };
  const pure = (e: Expr, what: string) => mentions(e, D) ? outside(what) : e;
  type Found = { key: string; equals: Expr; value: Expression; generation: number };
  type Guard = { names: Set<string>; distinct: [string, string][]; carried: Set<[string, string]> };
  const declared = new Set<string>();
  let generation = 0;

  /** `d.findIndex(p => p.key == value)`, the key test written either way round. */
  const findIndex = (e: Expr): { key: string; equals: Expr } | undefined => {
    if (e.k !== 'call' || e.f.k !== 'member' || e.f.p !== 'findIndex' || e.f.o.k !== 'id' || e.f.o.name !== D) return;
    const f = e.args[0];
    if (e.args.length !== 1 || f?.k !== 'fn' || f.stmts || f.params.length !== 1 || f.body.k !== 'bin' || f.body.op !== '==')
      return outside('findIndex takes one key test, `r => r.key == value`');
    const p = f.params[0];
    const field = (x: Expr) => x.k === 'member' && !x.opt && x.o.k === 'id' && x.o.name === p ? x.p : undefined;
    const { l, r } = f.body;
    const key = field(l) ?? field(r), equals = field(l) !== undefined ? r : l;
    if (key === undefined || mentions(equals, p)) return outside('findIndex takes one key test, `r => r.key == value`');
    pure(equals, 'a key value that reads the draft');
    return { key, equals };
  };
  /** `i >= 0`, `i != -1`, `i > -1`, `i != j`, joined by `&&`, over found indices only. */
  const guard = (e: Expr, found: Map<string, Found>): Guard | undefined => {
    const terms: Expr[] = [];
    const split = (x: Expr) => { if (x.k === 'bin' && x.op === '&&') { split(x.l); split(x.r); } else terms.push(x); };
    split(e);
    const names = new Set<string>(), distinct: [string, string][] = [];
    for (const t of terms) {
      if (t.k !== 'bin' || t.l.k !== 'id' || !found.has(t.l.name)) return;
      if ((t.op === '>=' && literal(t.r, 0)) || ((t.op === '!=' || t.op === '>') && minusOne(t.r))) names.add(t.l.name);
      else if (t.op === '!=' && t.r.k === 'id' && found.has(t.r.name)) distinct.push([t.l.name, t.r.name]);
      else return;
    }
    return { names, distinct, carried: new Set() };
  };

  const block = (stmts: Stmt[], locals: Locals, found: Map<string, Found>, guarded?: Guard, top = false): Lowered[] => {
    const out: Lowered[] = [];
    /** An operand: a found index is a row address, never a number to compute with. */
    const operand = (e: Expr, scope: Locals) => {
      for (const name of found.keys()) if (mentions(e, name)) outside(`found index ${name} used as a number (only \`${name}\` as a row, and \`${name} + 1\` as an insert place)`);
      return host.expression(e, scope);
    };
    /** `i != j` holds for this step: only a move of one to the other can carry it. */
    const apart = (a: string, b: string) => {
      const pair = guarded?.distinct.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
      if (pair) guarded!.carried.add(pair);
      return pair !== undefined;
    };
    const used = new Set<string>();
    const current = (name: string) => {
      const f = found.get(name)!;
      if (f.generation !== generation) outside(`index ${name} was found before an earlier change to the draft`);
      used.add(name);
      return f;
    };
    const keyed = (name: string, f: { key: string; value: Expression }) => {
      const safe = guarded?.names.has(name);
      if (!safe) host.warn(UNGUARDED);
      return { key: f.key, equals: f.value, ...(safe ? {} : { unguarded: true as const }) };
    };
    const inline = (e: Expr) => {
      const f = findIndex(e);
      if (!f) return;
      return { key: f.key, equals: f.equals, value: host.expression(f.equals, locals) };
    };
    /** The index operand of a splice, as a row. */
    const row = (e: Expr): RowRef => {
      if (e.k === 'id' && found.has(e.name)) return keyed(e.name, current(e.name));
      const f = inline(e);
      if (f) { host.warn(UNGUARDED); return { key: f.key, equals: f.value, unguarded: true }; }
      return { index: operand(pure(e, 'an index that reads the draft'), locals) };
    };
    /** The index operand of an inserting splice, as a place. `moving`: the found index of the row being moved. */
    const place = (e: Expr, moving?: string): RowPlace => {
      const after = e.k === 'bin' && e.op === '+' && literal(e.r, 1);
      const at = after ? (e as Extract<Expr, { k: 'bin' }>).l : e;
      if (at.k === 'id' && found.has(at.name)) {
        // In a move the index was found before the row was taken out: its old slot, not a fresh search.
        if (moving !== undefined && after) outside('a move to a found index plus one');
        // The move's own removal is the one change allowed since the search; an earlier one makes the slot stale.
        if (moving !== undefined && found.get(at.name)!.generation !== generation - 1) outside(`index ${at.name} was found before an earlier change to the draft`);
        const f = moving !== undefined ? (used.add(at.name), found.get(at.name)!) : current(at.name);
        const distinct = moving !== undefined && moving !== '' && apart(moving, at.name);
        return { ...keyed(at.name, f), side: moving !== undefined ? 'slot' : after ? 'after' : 'before', ...(distinct ? { distinct: true as const } : {}) };
      }
      const f = inline(at);
      if (f) {
        // A fresh search after the row was taken out. A guard on an index found with the same test covers it.
        const cover = [...(guarded?.names ?? [])].find(n => found.get(n)!.key === f.key && same(found.get(n)!.equals, f.equals) && found.get(n)!.generation === generation - (moving !== undefined ? 1 : 0));
        if (cover) used.add(cover); else host.warn(UNGUARDED);
        const distinct = cover !== undefined && moving !== undefined && moving !== '' && apart(moving, cover);
        return { key: f.key, equals: f.value, side: after ? 'after' : 'before', ...(cover ? {} : { unguarded: true as const }), ...(distinct ? { distinct: true as const } : {}) };
      }
      return { index: operand(pure(e, 'an index that reads the draft'), locals) };
    };
    const values = (es: Expr[]) => es.map(e => e.k === 'spread' ? outside('a spread argument') : operand(pure(e, 'a row that reads the draft'), locals));
    /** A replacement row may read the row it replaces, `d[i]`: that row is bound to a plan-only local. */
    const withRow = (index: Expr, body: (rewrite: <T>(node: T) => T, scope: Locals) => Lowered, value: unknown): Lowered => {
      const isRow = (e: Expr) => e.k === 'index' && !e.opt && e.o.k === 'id' && e.o.name === D && same(e.i, index);
      if (!mentions(value, D)) return body(x => x, locals);
      const bind = host.fresh('$row');
      const scope = new Map(locals).set(bind, { op: 'local', name: bind });
      const made = body(x => { const y = replace(x, isRow, { k: 'id', name: bind }); if (mentions(y, D)) outside('a row that reads the draft'); return y; }, scope);
      const { op, row: target, ...rest } = made as { op: string; row: RowRef };
      return { op, row: target, bind, ...rest } as Lowered;
    };
    const method = (e: Expr): Lowered | undefined => {
      if (e.k !== 'call' || e.f.k !== 'member' || e.f.opt || e.f.o.k !== 'id' || e.f.o.name !== D) return;
      const m = e.f.p, a = e.args;
      if (m === 'push' && a.length) return { op: 'listInsert', rows: values(a) };
      if (m === 'unshift' && a.length) return { op: 'listInsert', at: { index: { op: 'literal', value: 0 } }, rows: values(a) };
      if (m === 'pop' && !a.length) return { op: 'listRemove', row: { index: { op: 'neg', value: { op: 'literal', value: 1 } } } };
      if (m === 'shift' && !a.length) return { op: 'listRemove', row: { index: { op: 'literal', value: 0 } } };
      if (m !== 'splice') return outside(`${D}.${m}(…)`);
      if (a.length >= 3 && literal(a[1], 0)) { const at = place(a[0]); return { op: 'listInsert', at, rows: values(a.slice(2)) }; }
      if (a.length === 2 && literal(a[1], 1)) return { op: 'listRemove', row: row(a[0]) };
      if (a.length === 3 && literal(a[1], 1)) {
        const next = a[2], target = row(a[0]);
        const spread = next.k === 'rec' && next.fields.length > 0 && 'spread' in next.fields[0] ? next.fields[0].spread : undefined;
        if (next.k === 'rec' && spread && spread.k === 'index' && spread.o.k === 'id' && spread.o.name === D && same(spread.i, a[0])) {
          const rest = next.fields.slice(1);
          if (rest.some(f => 'spread' in f)) return outside('a second spread in a row copy');
          if (!rest.length) return outside('a row copy that changes no field');
          return withRow(a[0], (rewrite, scope) => ({ op: 'listEdit', row: target,
            fields: rest.map(f => ({ key: (f as { key: string }).key, value: operand(rewrite((f as { v: Expr }).v), scope) })) }), rest);
        }
        return withRow(a[0], (rewrite, scope) => ({ op: 'listReplace', row: target, value: operand(rewrite(next), scope) }), next);
      }
      return outside(`${D}.splice with these arguments (one row at a time: splice(i, 1), splice(i, 0, row…), splice(i, 1, row))`);
    };

    for (let n = 0; n < stmts.length; n++) {
      const st = stmts[n];
      if (st.k === 'let') {
        if (host.resolved(st.name) || st.name === D) throw new Error('a local shadows a resolved name: ' + st.name);
        if (declared.has(st.name)) return outside(`a second let ${st.name} in one draft block`);
        declared.add(st.name);
        const f = findIndex(st.e);
        if (f) {
          // The key value is read where the search stands; only the search itself waits for the operation.
          const simple = f.equals.k === 'lit' || f.equals.k === 'id';
          let value: Expression;
          if (simple) value = host.expression(f.equals, locals);
          else { const name = host.fresh('$key'); out.push(host.letStep(name, f.equals, locals)); value = locals.get(name)!; }
          found.set(st.name, { ...f, value, generation });
          locals.delete(st.name);
          continue;
        }
        // `let r = d[i]; d.splice(i, 1); d.splice(to, 0, r);`
        if (st.e.k === 'index' && !st.e.opt && st.e.o.k === 'id' && st.e.o.name === D) {
          const take = stmts[n + 1], put = stmts[n + 2], index = st.e.i;
          const call = (s: Stmt | undefined) => s?.k === 'expr' && s.e.k === 'call' && s.e.f.k === 'member' && s.e.f.p === 'splice' && s.e.f.o.k === 'id' && s.e.f.o.name === D ? s.e.args : undefined;
          const t = call(take), p = call(put);
          if (!t || !p || t.length !== 2 || !same(t[0], index) || !literal(t[1], 1) || p.length !== 3 || !literal(p[1], 0) || p[2].k !== 'id' || p[2].name !== st.name)
            return outside(`let ${st.name} = ${D}[…] without the move that follows it (${D}.splice(i, 1); ${D}.splice(to, 0, ${st.name}))`);
          if (stmts.slice(n + 3).some(s => mentions(s, st.name))) return outside(`${st.name} read again after the move`);
          const moving = index.k === 'id' && found.has(index.name) ? index.name : undefined;
          const from = row(index);
          generation++;
          const to = place(p[0], moving ?? '');
          out.push({ op: 'listMove', row: from, to });
          n += 2;
          continue;
        }
        out.push(host.letStep(st.name, pure(st.e, 'a local that reads the draft'), locals));
        continue;
      }
      if (st.k === 'sif') {
        const g = guard(st.c, found);
        if (g) {
          if (guarded) return outside('a findIndex guard inside another');
          if (st.f.length) return outside('else after a findIndex guard');
          const before = generation;
          const inner = block(st.t, new Map(locals), found, g);
          if (inner.length !== 1 || generation === before || !isListStep(inner[0])) return outside('a findIndex guard around anything but one list operation');
          // A test the step does not carry would be dropped: the web would skip the operation and the plan would not.
          if (g.distinct.some(pair => !g.carried.has(pair))) return outside('an `i != j` test around anything but a move of one of the two rows to the other');
          out.push(...inner);
          continue;
        }
        if ([...found.keys()].some(name => mentions(st.c, name))) return outside('a test of a found index other than `i >= 0`');
        if (guarded) return outside('an if inside a findIndex guard');
        const test = host.expression(pure(st.c, 'a test that reads the draft'), locals);
        const then = block(st.t, new Map(locals), new Map(found)), otherwise = block(st.f, new Map(locals), new Map(found));
        generation++;
        out.push({ op: 'if', test, then: then as Step[], else: otherwise as Step[] });
        continue;
      }
      if (st.k === 'expr') {
        const made = method(st.e);
        if (made) { generation++; out.push(made); continue; }
        return outside(show(st.e));
      }
      // Only as the last statement of the whole block: anywhere else it skips what follows.
      if (st.k === 'return' && !st.e && n === stmts.length - 1 && top) continue;
      if (st.k === 'return') return outside('return before the end of the draft block');
      return outside(st.k);
    }
    if (guarded) for (const name of guarded.names) if (!used.has(name)) outside(`a guard on ${name} around an operation that does not use it`);
    return out;
  };
  const steps = block(fn.stmts, new Map(outer), new Map(), undefined, true);
  // The web walks to the list and calls a method on it whatever the block decides, so it fails when the list has gone
  // even where nothing would change. A list step fails the same way; a block that can run none would not.
  const always = (list: Lowered[]): boolean => list.some(x => isListStep(x) || (x.op === 'if' && always(x.then as Lowered[]) && always(x.else as Lowered[])));
  if (!always(steps)) outside('a block that can finish without a list operation (an `if` with no `else`, or no operation at all): the web still fails there when the list has gone');
  return steps;
}

// ------------------------------------------------------------------ today's whole-list shapes
type Body = { name: string; sources: { name: string }[]; memos: object[]; actions: { name: string; steps: Step[] }[]; markup: unknown[]; bindings?: unknown };
type Write = Extract<Step, { op: 'write' }>;
export type WholeListHost = {
  /** The `listOps` option. */
  enabled: boolean;
  /** Steps already lowered from a form the plan cannot otherwise hold (`{ ...row, f: v }`), with the refusal to give
   *  when the list can be held after all. */
  provisional: Map<Step, string>;
  warn(step: Step, message: string): void;
  refuse(step: Step, message: string): never;
};
const listOf = (w: { source: string; path?: Write['path'] }): Expression | undefined => {
  let e: Expression = { op: 'read', source: w.source };
  for (const p of w.path ?? []) { if (!('key' in p)) return; e = { op: 'get', object: e, key: p.key }; }
  return e;
};
const usesLocal = (node: unknown, name: string): boolean => !!node && typeof node === 'object' && (Array.isArray(node) ? node.some(x => usesLocal(x, name))
  : (('op' in node && node.op === 'local' && 'name' in node && node.name === name) || Object.values(node).some(x => usesLocal(x, name))));
/** `row.key == value` over the lambda's row, either way round. */
function keyTest(test: Expression, op: 'eq' | 'ne', param: string): { key: string; equals: Expression } | undefined {
  if (test.op !== op) return;
  const field = (e: Expression) => e.op === 'get' && e.object.op === 'local' && e.object.name === param ? e.key : undefined;
  const key = field(test.left) ?? field(test.right);
  const equals = field(test.left) !== undefined ? test.right : test.left;
  if (key === undefined || usesLocal(equals, param)) return;
  return { key, equals };
}
/** The row step a whole-list write is, when it is one of the shapes. */
function rowShape(w: Write): Lowered | undefined {
  const list = listOf(w), v = w.value;
  if (!list) return;
  if (v.op === 'array') {
    const spreads = v.items.flatMap((x, i) => x.op === 'spread' ? [i] : []);
    if (spreads.length !== 1 || v.items.length < 2 || !same((v.items[spreads[0]] as { value: Expression }).value, list)) return;
    if (spreads[0] === 0) return { op: 'listInsert', rows: v.items.slice(1) };
    if (spreads[0] === v.items.length - 1) return { op: 'listInsert', at: { index: { op: 'literal', value: 0 } }, rows: v.items.slice(0, -1) };
    return;
  }
  if (v.op === 'filter' && same(v.array, list)) {
    const k = keyTest(v.body, 'ne', v.param);
    return k && { op: 'listRemove', row: { ...k, all: true } };
  }
  if (v.op === 'map' && same(v.array, list) && v.body.op === 'cond' && v.body.else.op === 'local' && v.body.else.name === v.param && v.body.then.op === 'object') {
    const k = keyTest(v.body.test, 'eq', v.param);
    return k && { op: 'listReplace', row: { ...k, all: true }, ...(usesLocal(v.body.then, v.param) ? { bind: v.param } : {}), value: v.body.then };
  }
}
const describe = (w: { source: string; path?: Write['path'] }, v?: Expression) =>
  w.source + (w.path ?? []).map(p => 'key' in p ? '.' + p.key : '[…]').join('') + ' := ' +
  (!v ? 'map(…, r => … ? { ...r, … } : r)' : v.op === 'array' ? '[…]' : v.op + '(…)');

/** Rewrites, in place, each whole-list write that is a row shape and can be shown to equal its row step; warns about
 *  the rest. The proof is deliberately coarse: the web holds
 *  and batches by change, and one change takes in every write that shares a run with a held one, so "this list is not
 *  written by a waiting run" is not enough. */
export function lowerWholeLists(bodies: Body[], host: WholeListHost): void {
  const flat = (steps: Step[]): Step[] => steps.flatMap(s => s.op === 'try' ? [s, ...flat(s.body), ...flat(s.catch)] : s.op === 'if' ? [s, ...flat(s.then), ...flat(s.else)] : [s]);
  type Run = { label: string; steps: Step[] };
  const runsOf = (body: Body): Run[] => {
    const runs: Run[] = body.actions.map(a => ({ label: 'action ' + a.name, steps: a.steps }));
    // A click bubbles: Solid calls the handler of the element and then those of the elements around it with no
    // flush between, so handlers of one event on nested elements are one change.
    type Handler = { name: string; steps: Step[] };
    const visit = (node: unknown, around: Handler[]): void => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(x => visit(x, around)); return; }
      const own: Handler[] = [];
      for (const key of ['events', 'attrs']) {
        const list = (node as Record<string, unknown>)[key];
        if (Array.isArray(list)) for (const h of list) if (h && typeof h === 'object' && Array.isArray(h.steps)) own.push(h as Handler);
      }
      for (const h of own) {
        const outer = around.filter(x => x.name === h.name);
        runs.push({ label: outer.length ? 'a handler, with the handlers of the elements around it,' : 'a handler', steps: [...h.steps, ...outer.flatMap(x => x.steps)] });
      }
      for (const [k, v] of Object.entries(node)) {
        if (k === 'events' || k === 'attrs') continue;
        if (k === 'steps' && Array.isArray(v)) runs.push({ label: 'a handler', steps: v as Step[] });
        else visit(v, [...around, ...own]);
      }
    };
    visit(body.markup, []);
    return runs;
  };
  // Anything that can hold a change, anywhere in the program.
  let holder: string | undefined;
  if (bodies.some(b => b.memos.some(m => 'await' in m))) holder = 'the program has an async value, which can hold any write';
  for (const body of bodies) for (const run of runsOf(body)) {
    if (holder) break;
    if (flat(run.steps).some(s => s.op === 'await' || s.op === 'optimistic' || s.op === 'refresh' || s.op === 'affects'))
      holder = `${run.label}${bodies.length > 1 ? ' of ' + body.name : ''} waits, and a change that is held takes in every write made in a run that shares a source with it; ` +
        'while it is held a whole-list write marks every row pending and a row operation would not';
  }
  const reads = (node: unknown, source: string): boolean => !!node && typeof node === 'object' && (Array.isArray(node) ? node.some(x => reads(x, source))
    : (('op' in node && node.op === 'read' && 'source' in node && node.source === source) || Object.values(node).some(x => reads(x, source))));
  for (const body of bodies) {
    const runs = runsOf(body);
    /** How many writes to `source` one run can make, through the actions it calls; Infinity when it cannot be counted. */
    const writes = (steps: Step[], source: string, seen: string[] = []): number => flat(steps).reduce((n, s) => {
      if (s.op === 'write' || isListStep(s)) return n + (s.source === source ? 1 : 0);
      if (s.op !== 'call') return n;
      if (!('action' in s)) return Infinity;                 // a callback prop: whatever its site passed
      const a = body.actions.find(x => x.name === s.action);
      if (!a || seen.includes(s.action)) return Infinity;
      return n + writes(a.steps, source, [...seen, s.action]);
    }, 0);
    const reaches = (steps: Step[], step: Step, seen: string[] = []): boolean => flat(steps).some(s => s === step ||
      (s.op === 'call' && 'action' in s && !seen.includes(s.action) && reaches(body.actions.find(x => x.name === s.action)?.steps ?? [], step, [...seen, s.action])));
    for (const run of runs) {
      for (const step of flat(run.steps)) {
        const provisional = host.provisional.get(step);
        const shape = provisional !== undefined ? step : step.op === 'write' && !step.inSetter ? rowShape(step) : undefined;
        const whole = step.op === 'write' && !step.inSetter && listOf(step) && ['array', 'filter', 'map', 'toSorted', 'slice'].includes(step.value.op);
        if (!shape && !whole) continue;
        const target = step as Write;
        const { op: _op, source: _source, path: _path, ...operands } = (shape ?? {}) as Record<string, unknown>;
        const crowded = runs.find(r => reaches(r.steps, step) && writes(r.steps, target.source) > 1);
        const reason = !shape ? 'it is not one of the row shapes (append, prepend, filter on a key, map on a key)'
          : body.bindings ? 'it is evaluated code'
          : !host.enabled ? 'lowering whole-list writes is off (the listOps option)'
          : bodies.length > 1 ? 'the program has more than one component, and a callback prop can put this write in a change with any other'
          : holder ? holder
          : crowded ? `${crowded.label} can write ${target.source} more than once in one change, and a whole-list write starts from the list as it was before the change`
          : reads(operands, target.source) ? `its operands read ${target.source}, which a whole-list write reads as it was before the change and a row operation reads as it goes`
          : undefined;
        if (!reason) {
          if (provisional !== undefined) continue;
          const { op, ...rest } = shape as { op: string };
          const made = { op, source: target.source, ...(target.path ? { path: target.path } : {}), ...rest };
          for (const k of Object.keys(step)) delete (step as Record<string, unknown>)[k];
          Object.assign(step, made);
          continue;
        }
        if (provisional !== undefined) host.refuse(step, `${provisional} (${describe(target)} is a row edit only where the list cannot be held: ${reason})`);
        host.warn(step, `${describe(target, target.value)} keeps whole-list handling: ${reason}.` + (shape ? ' Write it as a draft block to get the row operation.' : ''));
      }
    }
  }
}
