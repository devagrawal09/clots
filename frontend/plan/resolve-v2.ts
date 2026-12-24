// Turns a checked component into a plan: its state, expressions, actions and markup as data. Run the
// pinned checker, refuse diagnostics, take identities, kinds, reads, writes, calls and regions from CP-6, and read only
// what CP-6 lacks from the checked RX AST. Every CP-6 read, write and call of a used computation must appear in the
// plan, and every reactive read, write and call in the plan must be a CP-6 fact. Unsupported forms throw.
import { checkModules, type ModuleSet } from '../tsx/rx/compiler.ts';
import { actionInference } from '../tsx/rx/infer.ts';
import type { Decl, Expr, Stmt, Markup } from '../tsx/rx/ast.ts';
import { isTsxDraftWrite } from '../tsx/lower.ts';
import { evalSitesOf, type EvalSite } from '../eval/sites.ts';
import { InterfaceError, parseInterface, parseType, printInterface, sameInterface, type BindingDecl } from '../eval/interface.ts';
import { conforms, printType, typePlan, type Type } from './types.ts';
import { planDiagnostics, PlanSourceError } from './source-diagnostic.ts';
import { isListStep, lowerDraft, lowerWholeLists, type Lowered } from './list-ops.ts';

export type Scalar = string | number | boolean;
export type Lambda = { param: string; body: Expression };
export type Expression =
  | { op: 'literal'; value: Scalar }
  | { op: 'array'; items: Expression[] }
  | { op: 'spread'; value: Expression }
  | { op: 'trim' | 'toLowerCase'; value: Expression }
  | { op: 'includes'; left: Expression; right: Expression }
  | { op: 'object'; fields: { key: string; value: Expression }[] }
  | { op: 'read'; source: string }
  | { op: 'local'; name: string }
  | { op: 'get'; object: Expression; key: string }
  | { op: 'length'; array: Expression }
  | { op: 'slice'; array: Expression; start?: Expression; end?: Expression }
  | { op: 'index'; array: Expression; index: Expression }
  | ({ op: 'filter' | 'map' | 'findIndex'; array: Expression } & Lambda)
  | { op: 'toSorted'; array: Expression; params: [string, string]; body: Expression }
  /** A keyed map projection: only the whole value of a synchronous memo. */
  | { op: 'project'; key: string; value: Expression }
  | { op: 'add' | 'eq' | 'ne' | 'lt' | 'le' | 'gt' | 'ge' | 'and' | 'or'; left: Expression; right: Expression }
  | { op: 'localeCompare' | 'sub' | 'mul'; left: Expression; right: Expression }
  | { op: 'not'; value: Expression }
  | { op: 'neg'; value: Expression }
  | { op: 'cond'; test: Expression; then: Expression; else: Expression }
  /** v2.1: Solid's isPending(() => value) and latest(() => value). */
  | { op: 'pending' | 'latest'; value: Expression }
  /** v2.3: a prop read (`props.x`), through the site's getter: tracked in reactive contexts. */
  | { op: 'prop'; name: string }
  /** A value eval, the whole value of a memo. */
  | ({ op: 'eval' } & EvalNode & { type: HostType });
/** An eval site in the enclosing plan: its code (a reactive string), each binding's inner name and the
 *  outer source, memo, action or host it refers to, the derived binding interface, and the code's options. */
export type EvalNode = { code: Expression; bindings: { name: string; target: string }[]; interface: string; syntax: 'rx' | 'tsx'; check: 'strict' | 'lenient' };
/** An evaluated plan's bindings: names it reads (`read`, `store`) or calls (`action`) but never writes. */
export type InnerBinding = { name: string; kind: 'read' | 'store'; type: string } | { name: string; kind: 'action'; params: HostType[] };
export type PathSegment = { key: string } | { index: Expression };
export type Step =
  | { op: 'write'; source: string; path?: PathSegment[]; value: Expression; inSetter?: true }
  | { op: 'optimistic'; source: string; value: Expression }
  | { op: 'optimistic'; source: string; updater: Lambda }
  | { op: 'await'; host: string; args: Expression[]; bind: string }
  | { op: 'try'; body: Step[]; catch: Step[] }
  | { op: 'if'; test: Expression; then: Step[]; else: Step[] }
  | { op: 'let'; bind: string; value: Expression }
  | { op: 'return' }
  | { op: 'preventDefault'; event: Expression }
  | { op: 'call'; action: string; args: Expression[] }
  /** v2.3: a handler's call of a function prop (`props.onPick(x)`): a callback or an action its site passed. */
  | { op: 'call'; prop: string; args: Expression[] }
  /** v2.1: Solid's refresh(memo) and affects(memo), on an async memo. */
  | { op: 'refresh' | 'affects'; source: string }
  /** One row of the list at `source`/`path` inserted, removed, moved, replaced, or replaced by a
   *  copy with some fields changed. `inSetter`: an operand reads `source`, and sees the list being written. `bind`: the
   *  local that holds the row being replaced while `value` or `fields` are evaluated. */
  | { op: 'listInsert'; source: string; path?: PathSegment[]; at?: RowPlace; rows: Expression[]; inSetter?: true }
  | { op: 'listRemove'; source: string; path?: PathSegment[]; row: RowRef; inSetter?: true }
  | { op: 'listMove'; source: string; path?: PathSegment[]; row: RowRef; to?: RowPlace; inSetter?: true }
  | { op: 'listReplace'; source: string; path?: PathSegment[]; row: RowRef; bind?: string; value: Expression; inSetter?: true }
  | { op: 'listEdit'; source: string; path?: PathSegment[]; row: RowRef; bind?: string; fields: { key: string; value: Expression }[]; inSetter?: true };
/** One row of a list. By key: the first row of the list being written whose `key` field equals the
 *  value; when none does the step does nothing. `unguarded`: the source had no `if (i >= 0)`, so a missing key is index
 *  -1 and the step goes on by index, as JavaScript does. `all`: every matching row (remove, replace and edit only). */
export type RowRef =
  | { index: Expression }
  | { key: string; equals: Expression; unguarded?: true; all?: true };
/** Where a row goes: an index, or beside the first row with a key. `slot` (listMove only): the index that row had
 *  before the moved row was taken out. `distinct` (listMove only): do nothing when it is the moved row itself. */
export type RowPlace =
  | { index: Expression }
  | { key: string; equals: Expression; side: 'before' | 'after' | 'slot'; unguarded?: true; distinct?: true };
/** A list write that kept whole-list handling, or a hazard in one that was lowered. */
export type PlanWarning = { message: string; file: string; line?: number; column?: number };
export type View =
  /** v2.3: an element with a value attribute lists every attribute in `attrs`, in
   *  source order, and has no `events`. */
  | { kind: 'element'; tag: string; attrs?: Attr[]; events: { name: string; steps: Step[]; param?: string }[]; children: View[] }
  /** v2.3: an application of a component of the plan (`createComponent(Name, props)`). */
  | { kind: 'component'; name: string; props: PropArg[]; children?: View[] }
  /** v2.3: `{props.children}`, an element child: whatever the site passed, inserted as given. */
  | { kind: 'children' }
  | { kind: 'text'; value: Expression }
  | { kind: 'show'; when: Expression; children: View[]; fallback: View[] }
  | { kind: 'for'; each: Expression; item: string; key: 'identity'; children: View[] }
  /** A markup eval, an element child. */
  | ({ kind: 'eval' } & EvalNode)
  /** v2.1: Solid's <Loading fallback>children</Loading> and <Errored fallback={(err) => …}>children</Errored>. */
  | { kind: 'loading' | 'errored'; fallback: View[]; children: View[] };
export type HostType = 'number' | 'string' | 'boolean';
/** A memo: a derived value, or (v2.1) an async memo over one host call, Solid's createMemo(() => host(…args)). */
export type Memo = { name: string; value: Expression } | { name: string; await: { host: string; args: Expression[] } };
/** A host's result: a scalar type name, or (v2.1) a structured type in the eval interface grammar (printType's form). */
export type Host = { name: string; params: HostType[]; returns: string; pure?: true };
/** v2.3: an element attribute, a value or an event handler. A value the compiler sees as static (no call or member
 *  access in the TSX twin) is a prop of createElement with the events; the others are set by the template's one
 *  attribute effect. */
export type Attr = { name: string; value: Expression } | { name: string; steps: Step[]; param?: string };
/** v2.3: an argument at a component site: a value (a getter when dynamic), a callback (its parameters are locals of its
 *  steps), an action of the parent passed by name, or one of the parent's own function props passed on. */
export type PropArg =
  | { name: string; value: Expression }
  | { name: string; handler: { params: string[]; steps: Step[] } }
  | { name: string; action: string }
  | { name: string; forward: string };
/** v2.3: a component of the plan other than the entry: the props it reads, as values or as functions it calls. */
export type Component = {
  name: string;
  props: { name: string; kind: 'value' | 'function' | 'children' }[];
  sources: Plan['sources'];
  memos: Memo[];
  actions: Plan['actions'];
  markup: View[];
};
export type Plan = {
  /** 2, or 2.1 when the plan uses any v2.1 form, or 2.3 when it uses any v2.3 form
   *  (a v2.3 plan may use v2.1 forms too). */
  version: 2 | 2.1 | 2.3;
  component: string;
  hosts: Host[];
  /** Evaluated code only. */
  bindings?: InnerBinding[];
  sources: { name: string; kind: 'signal' | 'store' | 'optimistic'; seed: Expression; elementType?: Type }[];
  memos: Memo[];
  actions: { name: string; params: string[]; steps: Step[] }[];
  markup: View[];
  /** A value eval's code: its one expression. */
  value?: Expression;
  /** v2.3: the module's other components the entry applies, in declaration order. */
  components?: Component[];
};

const BINARY: Record<string, Exclude<Expression['op'], 'literal'>> = { '+': 'add', '-': 'sub', '*': 'mul', '==': 'eq', '!=': 'ne', '<': 'lt', '<=': 'le', '>': 'gt', '>=': 'ge', '&&': 'and', '||': 'or' };
const BUILTIN: Record<string, 'filter' | 'map' | 'findIndex'> = { filter: 'filter', map: 'map', indexOf: 'findIndex' };
const TYPES = new Set(['number', 'string', 'boolean']);

// A path beyond the literal seed is not necessarily impossible: another
// handler might replace the parent or append to it. Check the seed only
// while we can rule out such a write. Dynamic failures belong to the writer.
function checkStorePaths(seed: Expression, paths: PathSegment[][]) {
  const index = (e: Expression) => e.op === 'literal' && typeof e.value === 'number' ? e.value :
    e.op === 'neg' && e.value.op === 'literal' && typeof e.value.value === 'number' ? -e.value.value : undefined;
  const fail = () => { throw new Error('store path is sparse or missing'); };
  for (const path of paths) {
    let node: Expression | undefined = seed;
    for (const [i, part] of path.entries()) {
      const last = i === path.length - 1;
      if (paths.some(other => other !== path && other.length <= i + 1)) break;
      if ('key' in part && node?.op === 'object') {
        node = node.fields.find(f => f.key === part.key)?.value;
        if (!last && !node) fail();
      } else if ('index' in part && node?.op === 'array' && !node.items.some(e => e.op === 'spread')) {
        const n = index(part.index);
        if (n === undefined) break;
        if (n > node.items.length || (!last && n === node.items.length)) fail();
        node = node.items[n];
      } else break;
    }
  }
}

// RX retains annotations as text. Resolve only a named array or item in
// this module, never guess from writes, imported names or an empty seed.
function declaredElement(name: string, annotation: string, declarations: Decl[], seed: Expression): Type {
  const unsupported = (): never => { throw new Error('unsupported array element declaration: ' + name); };
  const seen = new Set<string>();
  function expand(text: string): string {
    const id = text.trim();
    if (TYPES.has(id) || !/^[A-Za-z_$][\w$]*$/.test(id)) return id;
    const defs = declarations.filter(d => d.k === 'typedecl' && d.name === id);
    const d = defs[0];
    if (seen.has(id) || defs.length !== 1 || d.k !== 'typedecl' || !d.text) return unsupported();
    seen.add(id);
    return expand(d.text.replace(/^(?:type\s+[\w$]+\s*=\s*|interface\s+[\w$]+\s*)/, ''));
  }
  const array = expand(annotation);
  if (!array.endsWith('[]')) return unsupported();
  let item: Type;
  try { item = parseType(expand(array.slice(0, -2))); }
  catch (e) { if (e instanceof InterfaceError) return unsupported(); throw e; }
  if (!TYPES.has(item.k) && !(item.k === 'record' && item.fields.every(([key, t]) =>
    key !== '__proto__' && TYPES.has(t.k)))) return unsupported();
  const mismatch = (): never => { throw new Error('array seed disagrees with declared element type: ' + name); };
  const literal = (e: Expression): Scalar => {
    if (e.op === 'literal') return e.value;
    if (e.op === 'neg' && e.value.op === 'literal' && typeof e.value.value === 'number') return -e.value.value;
    return mismatch();
  };
  if (seed.op !== 'array') return mismatch();
  for (const row of seed.items) {
    const value = row.op === 'object' ? Object.fromEntries(row.fields.map(f => [f.key, literal(f.value)])) : literal(row);
    if (!conforms(value, item) || (row.op === 'object' && row.fields.length !== Object.keys(value).length)) return mismatch();
  }
  return item;
}

/** Babel's confident evaluation, which Solid's compiler uses to fold a JSX child to static text: literals, `!`, the
 *  binary operators of the plan, short-circuiting `&&`/`||` and a conditional on a confident test (only the branch
 *  taken is evaluated). Any read, local or call is not confident. */
type Confident = { ok: true; v: unknown } | { ok: false };
export function confident(e: Expr, arithmetic = false): Confident {
  const no: Confident = { ok: false };
  const fold = (x: Expr) => confident(x, arithmetic);
  if (e.k === 'lit') return { ok: true, v: e.v };
  if (e.k === 'un' && e.op === '!') { const x = fold(e.e); return x.ok ? { ok: true, v: !x.v } : no; }
  if (arithmetic && e.k === 'un' && e.op === '-') { const x = fold(e.e); return x.ok ? { ok: true, v: -(x.v as number) } : no; }
  if (e.k === 'if') { const c = fold(e.c); return c.ok ? fold(c.v ? e.t : e.f) : no; }
  if (e.k !== 'bin') return no;
  const l = fold(e.l);
  if (e.op === '&&' || e.op === '||') return !l.ok ? no : (e.op === '&&' ? !l.v : l.v) ? l : fold(e.r);
  const r = fold(e.r);
  if (!l.ok || !r.ok) return no;
  const a = l.v as any, b = r.v as any;
  switch (e.op) {
    case '+': return { ok: true, v: a + b };
    case '-': return arithmetic ? { ok: true, v: a - b } : no;
    case '*': return arithmetic ? { ok: true, v: a * b } : no;
    case '==': return { ok: true, v: a === b };
    case '!=': return { ok: true, v: a !== b };
    case '<': return { ok: true, v: a < b };
    case '<=': return { ok: true, v: a <= b };
    case '>': return { ok: true, v: a > b };
    case '>=': return { ok: true, v: a >= b };
    default: return no;
  }
}

/** `bindings`: the plan is evaluated code. The frontend declared each binding at the top
 *  of the component (a placeholder source, or an action with an empty body); they become the plan's `bindings`, and any
 *  write to one is refused. */
/** `async`: also accept plan v2.1's forms; a plan that uses none of them is the v2
 *  plan byte for byte. Without it (the v2 builder) they are refused as before. */
export function resolvePlanV2(set: ModuleSet, opts: { bindings?: BindingDecl[]; async?: boolean; compose?: boolean;
  /** Also lower today's whole-list shapes to row steps where the list can never be held. Off by
   *  default: it changes the plan of programs admitted before the row steps existed. */
  listOps?: boolean;
  /** Called for each list write that keeps whole-list handling and for each lowered hazard. Never changes the plan. */
  onWarning?: (warning: PlanWarning) => void } = {}): Plan {
  const refuse = planDiagnostics(set);
  // A warning is located exactly as a refusal at the same node would be.
  const warn = (message: string, node?: object) => {
    if (!opts.onWarning) return;
    try { refuse(message, node, set.entry); } catch (e) {
      if (e instanceof PlanSourceError) opts.onWarning({ message, file: e.location.file, line: e.location.line, column: e.location.column });
      else opts.onWarning({ message, file: set.entry });
    }
  };
  const atSource = <T>(node: object | undefined, run: () => T): T => {
    try { return run(); } catch (e) {
      if (!(e instanceof Error) || (e.constructor !== Error && !(e instanceof InterfaceError))) throw e;
      return refuse(e.message, node, set.entry, undefined, { cause: e });
    }
  };
  const checked = checkModules(set);
  if (checked.diags.length) return refuse(JSON.stringify(checked.diags), undefined, checked.diags[0].file, checked.diags[0].line);
  if (set.order.length !== 1) {
    const imported = set.programs.get(set.entry)?.decls.find(d => d.k === 'import' && d.resolved);
    return refuse('plan v2 supports one RX module plus host imports', imported);
  }
  const file = set.order[0], program = set.programs.get(file)!, model = checked.models.get(file)!;
  const entry = program.decls.find(d => d.k === 'component' && d.isDefault);
  if (!entry || entry.k !== 'component') return refuse('expected one default component', program.decls[0] ?? program.view[0]);
  type ComponentDecl = typeof entry;
  // v2.3: the module's other components, applied by name from the entry down.
  const others = program.decls.filter((d): d is ComponentDecl => d.k === 'component' && d !== entry);
  const extra = program.decls.find(d => d.k !== 'import' && d.k !== 'typedecl' && d !== entry && !(opts.compose && d.k === 'component'));
  if (extra) return refuse('plan v2 supports one component and imports', extra);
  if (entry.propsType) return refuse('the entry component takes no props', entry);
  const imports = model.symbols.filter(s => s.kind === 'import');
  const propsSyms = new Set(model.symbols.filter(s => s.kind === 'props').map(s => s.id));
  const sites = evalSitesOf(program);
  const inner = opts.bindings ? new Map(opts.bindings.filter(d => d.kind !== 'host').map(d => [d.name, d])) : undefined;
  type Comp = typeof model.computations[number];
  type Sym = typeof model.symbols[number];
  let v21 = false, v23 = false;

  // Each used computation collects the facts its plan encodes; finish() requires them to equal CP-6's exactly. A prop is
  // read by name (CP-6's `field` on a props symbol); any other symbol by itself (CP-6 also records the first member name
  // of a member read, which the plan's `get` carries).
  type Seen = { c: Comp; reads: Set<string>; writes: Set<string>; calls: Set<number> };
  const used: Seen[] = [];
  const computationSource = new Map<Comp, object>();
  const viewSource = new WeakMap<View, Markup>();
  const seen = (c: Comp): Seen => { const s = { c, reads: new Set<string>(), writes: new Set<string>(), calls: new Set<number>() }; used.push(s); return s; };
  const readKey = (sym: number, field?: string) => sym + (propsSyms.has(sym) && field !== undefined ? '.' + field : '');
  const finish = () => {
    for (const { c, reads, writes, calls } of used) {
      const want = (xs: (string | number)[]) => JSON.stringify([...new Set(xs.map(String))].sort());
      const at = c.kind + ':' + (c.name ?? c.at);
      const node = computationSource.get(c) ?? entry;
      if (want([...reads]) !== want(c.reads.map(r => readKey(r.sym, r.field)))) refuse('reads differ from CP-6 in ' + at, node);
      if (want([...writes]) !== want(c.writes.map(w => w.sym + ' ' + w.op + (w.path ? ' path' : '')))) refuse('writes differ from CP-6 in ' + at, node);
      if (want([...calls]) !== want(c.calls)) refuse('calls differ from CP-6 in ' + at, node);
    }
  };
  let temporary = 0, snapshot = 0;
  // Where each whole-list write came from, and the row edits that stand only if their list is never held.
  const stepSource = new WeakMap<Step, object>();
  const provisional = new Map<Step, string>();

  // ------------------------------------------------------------- hosts, the module's imports
  const hosts: Host[] = [];
  // The first memo that is `await host(…)` itself, its call resolved by CP-6 to this import.
  const waitingMemo = (sym: Sym) => {
    for (const c of program.decls) if (c.k === 'component') for (const d of c.decls)
      if (d.k === 'eq' && d.e.k === 'await' && d.e.e.k === 'call' && d.e.e.f.k === 'id' && d.e.e.f.name === sym.name && model.computations.some(x =>
        x.name === d.name && x.calls.includes(sym.id) && model.regions.some(r => r.id === x.region && r.kind === 'component' && r.name === c.name))) return d.name;
  };
  for (const sym of imports) {
    const imp = program.decls.find(d => d.k === 'import' && d.names.some(n => n.alias === sym.name));
    if (!imp || imp.k !== 'import' || !imp.declared) return refuse('host ' + sym.name + ' needs a declaration file', imp ?? entry);
    const name = imp.names.find(n => n.alias === sym.name)!.name;
    const decl = set.declarations?.get(imp.declared)?.find(d => d.name === name);
    // v2.1: a host may be pure (a query: RX calls only pure hosts in reactive scope, IO-2) and return a structured type.
    const returns = decl?.kind === 'fn' && decl.ret && opts.async ? hostResult(decl.ret) : decl?.kind === 'fn' && decl.ret && TYPES.has(decl.ret) ? decl.ret : undefined;
    if (!decl || decl.kind !== 'fn' || (decl.pure && !opts.async) || decl.rejects || decl.side || !returns || decl.ptypes?.length !== decl.params.length || !decl.ptypes.every(t => t && TYPES.has(t))) {
      // `pure` alone is in the way: the declaration is right, and what it is for is not supported. Say that instead.
      if (decl?.kind === 'fn' && decl.pure && !decl.rejects && !decl.side && returns && decl.ptypes?.length === decl.params.length && decl.ptypes.every(t => t && TYPES.has(t))) {
        const memo = waitingMemo(sym);
        return refuse(memo ? 'memo ' + memo + ' waits on host ' + sym.name + ': async memos are outside plan v2'
          : 'host ' + sym.name + ' is declared pure: pure hosts are outside plan v2', imp);
      }
      return refuse('host ' + sym.name + ' must be declared fn ' + name + '(scalar…): ' + (opts.async ? 'type (pure allowed)' : 'scalar'), imp);
    }
    if (name !== sym.name) return refuse('aliased host imports are outside plan v2', imp);
    if (decl.pure || !TYPES.has(returns)) v21 = true;
    hosts.push({ name, params: decl.ptypes as HostType[], returns, ...(decl.pure ? { pure: true as const } : {}) });
  }

  // ------------------------------------------------------------- eval sites, in the entry only
  const evalNodes: { node: EvalNode; site: EvalSite }[] = [];
  type Body = Pick<Plan, 'sources' | 'memos' | 'actions' | 'markup'> & { props: Component['props']; bindings?: InnerBinding[] };

  const build = (decl: ComponentDecl, isEntry: boolean): Body => atSource(decl, () => {
    const region = model.regions.find(r => r.kind === 'component' && r.name === decl.name);
    if (!region) throw new Error('missing resolved component ' + decl.name);
    const symbols = model.symbols.filter(s => s.region === region.id || s.kind === 'import');
    const propsSym = isEntry ? undefined : symbols.find(s => s.kind === 'props');
    const symbol = (name: string) => { const s = symbols.find(s => s.name === name); if (!s) throw new Error('unresolved ' + name); return s; };
    const bindings = isEntry ? inner : undefined;
    // v2.1: the async memos (`x = await host(…)`), known before any body that refreshes or probes them is read.
    const asyncNames = new Set(opts.async ? decl.decls.flatMap(d => d.k === 'eq' && d.e.k === 'await' ? [d.name] : []) : []);
    const comp = (kind: string, name: string) => {
      const c = model.computations.find(c => c.region === region.id && c.kind === kind && c.name === name);
      if (!c) throw new Error('missing computation ' + kind + ':' + name);
      const node = decl.decls.find(d => 'name' in d && d.name === name);
      if (node) computationSource.set(c, node);
      return c;
    };
    const body: Body = { sources: [], memos: [], actions: [], markup: [], props: [], ...(bindings ? { bindings: [] } : {}) };
    const searches: Expression[] = [];
    const writesBySource = new Map<string, PathSegment[][]>();
    const pathSites: Extract<Stmt, { k: 'write' }>[] = [];
    const listTargets = new Set<string>();
    // v2.3: each prop this component reads, as a value (`props.x`) or as a function it calls (`props.f(…)`).
    const useProp = (name: string, kind: Component['props'][number]['kind']) => {
      const had = body.props.find(p => p.name === name);
      if (had && had.kind !== kind) throw new Error('the prop ' + name + ' of ' + decl.name + ' is both read as a value and called');
      if (!had) body.props.push({ name, kind });
    };
    const isProps = (e: Expr, locals: Locals) => propsSym !== undefined && e.k === 'id' && e.name === decl.props && !locals.has(e.name);
    const propRead = (s: Seen, p: string) => {
      if (!s.c.reads.some(r => r.sym === propsSym!.id && r.field === p)) throw new Error('prop read absent from CP-6: ' + p);
      s.reads.add(readKey(propsSym!.id, p));
      v23 = true;
    };

    // An undefined binding is in scope but unreadable (the unencoded catch argument).
    type Locals = Map<string, Expression | undefined>;
    const lambda = (e: Expr, s: Seen, locals: Locals): Lambda => atSource(e, () => {
      if (e.k !== 'fn' || e.params.length !== 1 || e.stmts?.length) throw new Error('a builtin or updater takes one (x) => expression');
      const param = e.params[0];
      if (symbols.some(x => x.name === param)) throw new Error('a local shadows a resolved name: ' + param);
      return { param, body: expression(e.body, s, new Map(locals).set(param, { op: 'local', name: param })) };
    });
    const reactive = (sym: Sym) => sym.kind === 'source' || sym.kind === 'eq';
    const expression = (e: Expr, s: Seen, locals: Locals): Expression => atSource(e, () => {
      switch (e.k) {
        case 'lit':
          if (typeof e.v === 'number' && !Number.isSafeInteger(e.v))
            throw new Error('unsupported literal ' + e.v + ': plan numbers are safe integers');
          if (typeof e.v === 'string' || typeof e.v === 'boolean' || typeof e.v === 'number') return { op: 'literal', value: e.v };
          throw new Error('unsupported literal ' + JSON.stringify(e.v));
        case 'id': {
          if (locals.has(e.name)) {
            const local = locals.get(e.name);
            if (!local) throw new Error('unresolved ' + e.name);
            return local;
          }
          const sym = symbol(e.name);
          if (!reactive(sym)) throw new Error('not a value: ' + e.name);
          if (asyncNames.has(sym.name) && (s.c.kind === 'handler' || s.c.kind === 'action'))
            throw new Error('an async memo is read only in reactive contexts in plan v2.1: ' + e.name);
          if (!s.c.reads.some(r => r.sym === sym.id)) throw new Error('read absent from CP-6: ' + e.name);
          s.reads.add(readKey(sym.id));
          return { op: 'read', source: sym.name };
        }
        case 'member':
          if (e.opt) throw new Error('optional member access is outside plan v2');
          if (isProps(e.o, locals)) {
            if (e.p === 'children') throw new Error('props.children is read only as an element child in plan v2.3');
            propRead(s, e.p);
            useProp(e.p, 'value');
            return { op: 'prop', name: e.p };
          }
          return e.p === 'length' ? { op: 'length', array: expression(e.o, s, locals) } : { op: 'get', object: expression(e.o, s, locals), key: e.p };
        case 'arr': return { op: 'array', items: e.items.map(x => x.k === 'spread'
          ? { op: 'spread', value: expression(x.e, s, locals) } : expression(x, s, locals)) };
        case 'index':
          if (e.opt) throw new Error('optional index access is outside plan v2');
          return { op: 'index', array: expression(e.o, s, locals), index: expression(e.i, s, locals) };
        case 'rec': return { op: 'object', fields: e.fields.map(f => {
          if (!('key' in f)) throw new Error('object spreads are outside plan v2');
          // JS object literals treat this as a prototype setter, not an own
          // field. A data-only object node cannot reproduce that behavior.
          if (f.key === '__proto__') throw new Error('record literal __proto__ is outside plan v2');
          return { key: f.key, value: expression(f.v, s, locals) };
        }) };
        case 'bin': {
          const op = BINARY[e.op];
          if (!op) throw new Error('unsupported operator ' + e.op);
          const left = expression(e.l, s, locals), right = expression(e.r, s, locals);
          if (op === 'add' || op === 'sub' || op === 'mul') {
            const result = confident(e, true);
            if (result.ok && typeof result.v === 'number' && !Number.isSafeInteger(result.v))
              throw new Error(op + ': plan numbers are safe integers');
          }
          return { op, left, right } as Expression;
        }
        case 'un':
          if (e.op === '!') return { op: 'not', value: expression(e.e, s, locals) };
          if (e.op === '-') return { op: 'neg', value: expression(e.e, s, locals) };
          throw new Error('unsupported operator ' + e.op);
        case 'if': return { op: 'cond', test: expression(e.c, s, locals), then: expression(e.t, s, locals), else: expression(e.f, s, locals) };
        // createOptimistic(value): a constant seed the optimistic source reverts to.
        case 'peek':
          if (e.e.k !== 'lit') throw new Error('createOptimistic takes a function or a constant');
          return expression(e.e, s, locals);
        case 'pending': case 'latest':
          if (!opts.async) throw new Error('unsupported expression ' + e.k);
          v21 = true;
          return { op: e.k, value: expression(e.e, s, locals) };
        case 'call': {
          if (e.f.k === 'member' && !e.f.opt) {
            const method = e.f.p;
            if ((method === 'trim' || method === 'toLowerCase') && !e.args.length)
              return { op: method, value: expression(e.f.o, s, locals) };
            if (method === 'includes' && e.args.length === 1) {
              const search: Expression = { op: method, left: expression(e.f.o, s, locals), right: expression(e.args[0], s, locals) };
              searches.push(search);
              return search;
            }
            if (e.f.p === 'slice') {
              if (e.args.length > 2) throw new Error('slice takes zero, one or two bounds');
              const array = expression(e.f.o, s, locals);
              const [start, end] = e.args.map(a => expression(a, s, locals));
              return { op: 'slice', array, ...(start ? { start } : {}), ...(end ? { end } : {}) };
            }
            if (e.f.p === 'localeCompare') {
              if (e.args.length !== 1) throw new Error('localeCompare takes one argument (the default locale)');
              return { op: 'localeCompare', left: expression(e.f.o, s, locals), right: expression(e.args[0], s, locals) };
            }
            if (e.f.p === 'toSorted') {
              const f = e.args[0];
              if (e.args.length !== 1 || f.k !== 'fn' || f.params.length !== 2 || f.stmts)
                throw new Error('toSorted takes one (a, b) => expression comparator');
              const [a, b] = f.params;
              if (a === b) throw new Error('toSorted comparator parameters must be distinct');
              for (const p of f.params) if (symbols.some(x => x.name === p)) throw new Error('a local shadows a resolved name: ' + p);
              const array = expression(e.f.o, s, locals), scope = new Map(locals);
              scope.set(a, { op: 'local', name: a });
              scope.set(b, { op: 'local', name: b });
              return { op: 'toSorted', array, params: [a, b], body: expression(f.body, s, scope) };
            }
          }
          if (e.f.k !== 'id' || !BUILTIN[e.f.name] || locals.has(e.f.name) || symbols.some(x => x.name === (e.f as { name: string }).name) || e.args.length !== 2) {
            const method = e.f.k === 'member' ? e.f.p : e.f.k === 'index' && e.f.i.k === 'lit' && typeof e.f.i.v === 'string' ? e.f.i.v : undefined;
            return refuse('unsupported call' + (method !== undefined ? ' ' + method : ''), e);
          }
          return { op: BUILTIN[e.f.name], array: expression(e.args[0], s, locals), ...lambda(e.args[1], s, locals) } as Expression;
        }
        default: throw new Error('unsupported expression ' + e.k);
      }
    });

    const host = (call: Expr, s: Seen, locals: Locals) => atSource(call, () => {
      if (call.k !== 'call' || call.f.k !== 'id') throw new Error('only await of a host call is supported');
      if (locals.has(call.f.name)) throw new Error('only await of a host call is supported');
      const h = symbol(call.f.name);
      if (h.kind !== 'import' || !s.c.calls.includes(h.id)) throw new Error('host call absent from CP-6');
      s.calls.add(h.id);
      return { host: h.name, args: call.args.map(a => expression(a, s, locals)) };
    });
    // inAction: an action body (awaits allowed, action calls not: nested actions are outside v2); otherwise a plain handler.
    const steps = (stmts: Stmt[], s: Seen, locals: Locals, inAction: boolean, event?: Expression): Step[] => stmts.flatMap((st): Step[] => atSource(st.k === 'expr' ? st.e : st, () => {
      if (st.k === 'let') {
        if (st.e.k !== 'await') {
          if (symbols.some(x => x.name === st.name)) throw new Error('a local shadows a resolved name: ' + st.name);
          const value = expression(st.e, s, locals);
          // Plan-only names cannot collide with authored parameters, including those inside a later lambda.
          const bind = '$let:' + snapshot++;
          locals.set(st.name, { op: 'local', name: bind });
          return [{ op: 'let', bind, value }];
        }
        if (!inAction) throw new Error('a plain handler never awaits');
        if (st.e.init || st.e.stream) throw new Error('only let x = await host(…) is supported');
        if (symbols.some(x => x.name === st.name)) throw new Error('a local shadows a resolved name: ' + st.name);
        const bind = '$await' + temporary++;
        const step: Step = { op: 'await', ...host(st.e.e, s, locals), bind };
        locals.set(st.name, { op: 'local', name: bind });
        return [step];
      }
      if (st.k === 'try') {
        if (st.fin) throw new Error('finally is outside plan v2; only untyped try/catch is supported');
        if (!inAction) throw new Error('a plain handler has no try: it never awaits, so nothing in it is caught');
        if (!st.handler || st.catchClasses) throw new Error('only untyped try/catch is supported');
        const caught = new Map(locals);
        if (st.catchName) caught.set(st.catchName, undefined);
        return [{ op: 'try', body: steps(st.body, s, new Map(locals), inAction), catch: steps(st.handler, s, caught, inAction) }];
      }
      if (st.k === 'sif') {
        return [{ op: 'if', test: expression(st.c, s, locals), then: steps(st.t, s, new Map(locals), inAction, event), else: steps(st.f, s, new Map(locals), inAction, event) }];
      }
      if (st.k === 'return') {
        if (st.e) throw new Error('return with a value is outside plan v2');
        return [{ op: 'return' }];
      }
      if (st.k === 'expr') {
        const call = st.e;
        if (call.k === 'call' && call.f.k === 'member' && call.f.p === 'preventDefault' && !isProps(call.f.o, locals)) {
          const receiver = call.f.o;
          // Only the actual markup event parameter, not a look-alike, alias, or shadowing local.
          if (!event || call.f.opt || call.args.length || receiver.k !== 'id' || locals.get(receiver.name) !== event)
            throw new Error('preventDefault() requires the element handler event parameter');
          return [{ op: 'preventDefault', event }];
        }
        if (call.k === 'call' && call.f.k === 'member' && isProps(call.f.o, locals)) {
          // v2.3: a call of a function prop (a callback or an action its site passed), a snapshot read of the prop.
          if (inAction) throw new Error('an action calling a function prop is outside plan v2.3');
          propRead(s, call.f.p);
          useProp(call.f.p, 'function');
          return [{ op: 'call', prop: call.f.p, args: call.args.map(x => expression(x, s, locals)) }];
        }
        if (call.k === 'call' && call.f.k === 'member')
          throw new Error('unsupported method statement ' + call.f.p);
        if (call.k !== 'call' || call.f.k !== 'id') throw new Error('only an action call is an expression statement');
        if (['onSettled', 'onFlush'].includes(call.f.name) && !symbols.some(x => x.name === (call.f as { name: string }).name))
          throw new Error('unsupported effect ' + call.f.name);
        if (inAction) throw new Error('an action calling an action (nested transactions) is outside plan v2');
        const a = symbol(call.f.name);
        if (a.kind !== 'action' || !s.c.calls.includes(a.id)) throw new Error('action call absent from CP-6');
        s.calls.add(a.id);
        return [{ op: 'call', action: a.name, args: call.args.map(x => expression(x, s, locals)) }];
      }
      if ((st.k === 'refresh' || st.k === 'affects') && opts.async) {
        // v2.1: Solid's refresh(memo) / affects(memo), on an async memo. affects marks pending until the action's
        // transaction lands, so it is an action step; a plain refresh is a quiet re-ask.
        if (st.k === 'affects' && !inAction) throw new Error('affects is an action step');
        const target = symbol(st.name);
        if (target.kind !== 'eq' || !asyncNames.has(target.name)) throw new Error(st.k + ' targets an async memo in plan v2.1: ' + st.name);
        if (!s.c.writes.some(w => w.sym === target.id && w.op === st.k && !w.path)) throw new Error(st.k + ' absent from CP-6');
        s.writes.add(target.id + ' ' + st.k);
        v21 = true;
        return [{ op: st.k, source: target.name }];
      }
      if (st.k !== 'write' && st.k !== 'optimistic') throw new Error('unsupported step ' + st.k);
      if (st.target.ctx) throw new Error('context writes are outside plan v2');
      const target = symbol(st.target.name);
      const path = st.target.path.length > 0;
      if (target.kind !== 'source') throw new Error('writes target sources');
      if (!s.c.writes.some(w => w.sym === target.id && w.op === st.k && !!w.path === path)) throw new Error('write absent from CP-6');
      s.writes.add(target.id + ' ' + st.k + (path ? ' path' : ''));
      if (st.k === 'optimistic') {
        if (!inAction) throw new Error('a plain handler never guesses: RX infers a guessing handler as an action (AC-1b)');
        if (path) throw new Error('optimistic path writes (createOptimisticStore) are outside plan v2');
        if (st.e.k === 'fn') return [{ op: 'optimistic', source: target.name, updater: lambda(st.e, s, locals) }];
        return [{ op: 'optimistic', source: target.name, value: expression(st.e, s, locals) }];
      }
      if (st.e.k === 'fn') {
        // A draft block is a run of row steps on this list.
        const segments = st.target.path.map((p): PathSegment =>
          typeof p === 'string' ? { key: p } : { index: expression(p, s, locals) });
        const lowered = lowerDraft(st.e, locals, {
          expression: (e, scope) => expression(e, s, scope),
          letStep: (name, value, scope) => {
            const bind = '$let:' + snapshot++;
            const made: Step = { op: 'let', bind, value: expression(value, s, scope) };
            scope.set(name, { op: 'local', name: bind });
            return made;
          },
          fresh: prefix => prefix + ':' + snapshot++,
          resolved: name => symbols.some(x => x.name === name),
          warn: message => warn(message, st),
        });
        const own = (node: unknown): boolean => !!node && typeof node === 'object' && (Array.isArray(node) ? node.some(own)
          : (('op' in node && node.op === 'read' && 'source' in node && node.source === target.name) || Object.values(node).some(own)));
        const attach = (step: Lowered): Step => {
          if (step.op === 'if') return { ...step, then: (step.then as Lowered[]).map(attach), else: (step.else as Lowered[]).map(attach) };
          if (!isListStep(step)) {
            if (own(step)) throw new Error('a draft block reads its own source by name outside a list operation: read the draft');
            return step as Step;
          }
          const { op, ...rest } = step as { op: string };
          return { op, source: target.name, ...(path ? { path: segments } : {}), ...rest, ...(own(rest) ? { inSetter: true } : {}) } as Step;
        };
        if (!writesBySource.has(target.name)) writesBySource.set(target.name, []);
        writesBySource.get(target.name)!.push(segments);
        listTargets.add(target.name);
        return lowered.map(attach);
      }
      const before: Step[] = [];
      let value: Expression;
      // `xs := map(xs, r => r.key == k ? { ...r, f: v } : r)`. A plan object has no spread, so this
      // is a row edit or nothing: the pass after the build keeps it only where the list can never be held.
      const copyEdit = (): Step | undefined => {
        const call = st.e;
        if (!opts.listOps || st.k !== 'write' || call.k !== 'call' || call.f.k !== 'id' || call.f.name !== 'map' || locals.has('map') || symbols.some(x => x.name === 'map')) return;
        const [array, f] = call.args;
        if (call.args.length !== 2 || f.k !== 'fn' || f.stmts || f.params.length !== 1 || f.body.k !== 'if') return;
        const p = f.params[0], { c, t, f: otherwise } = f.body;
        const first = t.k === 'rec' ? t.fields[0] : undefined;
        if (otherwise.k !== 'id' || otherwise.name !== p || t.k !== 'rec' || !first || !('spread' in first) || first.spread.k !== 'id' || first.spread.name !== p) return;
        if (c.k !== 'bin' || c.op !== '==' || t.fields.slice(1).some(x => !('key' in x) || x.key === '__proto__')) return;
        if (st.target.path.some(x => typeof x !== 'string') || symbols.some(x => x.name === p)) return;
        let list: Expression = { op: 'read', source: target.name };
        for (const key of st.target.path as string[]) list = { op: 'get', object: list, key };
        if (JSON.stringify(expression(array, s, locals)) !== JSON.stringify(list)) return;
        const scope = new Map(locals).set(p, { op: 'local', name: p });
        const test = expression(c, s, scope) as { op: 'eq'; left: Expression; right: Expression };
        const field = (e: Expression) => e.op === 'get' && e.object.op === 'local' && e.object.name === p ? e.key : undefined;
        const key = field(test.left) ?? field(test.right), equals = field(test.left) !== undefined ? test.right : test.left;
        if (key === undefined || JSON.stringify(equals).includes(JSON.stringify({ op: 'local', name: p }))) return;
        const fields = t.fields.slice(1).map(x => ({ key: (x as { key: string }).key, value: expression((x as { v: Expr }).v, s, scope) }));
        const uses = JSON.stringify(fields).includes(JSON.stringify({ op: 'local', name: p }));
        return { op: 'listEdit', source: target.name, ...(path ? { path: (st.target.path as string[]).map(key => ({ key })) } : {}),
          row: { key, equals, all: true }, ...(uses ? { bind: p } : {}), fields };
      };
      const edit = copyEdit();
      if (edit) {
        provisional.set(edit, 'object spreads are outside plan v2');
        stepSource.set(edit, st);
        if (!writesBySource.has(target.name)) writesBySource.set(target.name, []);
        writesBySource.get(target.name)!.push(edit.op === 'listEdit' ? edit.path ?? [] : []);
        return [edit];
      }
      if (st.e.k === 'await') {
        if (!inAction) throw new Error('a plain handler never awaits');
        if (st.e.init || st.e.stream) throw new Error('only await host(…) is supported');
        const bind = '$await' + temporary++;
        before.push({ op: 'await', ...host(st.e.e, s, locals), bind });
        value = { op: 'local', name: bind };
      } else value = expression(st.e, s, locals);
      if (!path && decl.decls.some(x => x.k === 'source' && x.name === target.name && x.init.k === 'arr') &&
          !['array', 'filter', 'map', 'toSorted', 'slice', 'index', 'read', 'get', 'local', 'cond'].includes(value.op))
        throw new Error('a root array write requires an array: ' + target.name);
      const segments = st.target.path.map((p): PathSegment =>
        typeof p === 'string' ? { key: p } : { index: expression(p, s, locals) });
      if (path) pathSites.push(st);
      if (!writesBySource.has(target.name)) writesBySource.set(target.name, []);
      writesBySource.get(target.name)!.push(segments);
      const written: Step = { op: 'write', source: target.name, ...(path ? { path: segments } : {}), value, ...(path && isTsxDraftWrite(st) ? { inSetter: true } : {}) };
      stepSource.set(written, st);
      return [...before, written];
    }));

    const evalNode = <T extends object>(head: T, site: EvalSite, s: Seen, locals: Locals, tail: object = {}): T & EvalNode => {
      if (!isEntry) throw new Error('eval sites are outside the components a v2.3 entry applies');
      const bound = site.bindings.map(b => {
        const t = symbols.find(x => x.name === b.target);
        if (!t || locals.has(b.target) || !['source', 'eq', 'action', 'import'].includes(t.kind))
          throw new Error('eval binding ' + b.name + ': ' + b.target + ' is not a source, memo, action or host import of ' + decl.name);
        return { name: b.name, target: b.target };
      });
      const node = { ...head, code: expression(site.code, s, locals), bindings: bound, interface: '', syntax: site.options.syntax, check: site.options.check, ...tail };
      evalNodes.push({ node, site });
      return node;
    };

    // ------------------------------------------------------------- declarations, in resolved symbol order
    const declare = (sym: Sym, d: Decl | undefined) => atSource(d ?? decl, () => {
      const bound = bindings?.get(sym.name);
      if (bound) {
        // A binding of evaluated code: declared by the frontend, read here, written only through actions it is passed.
        const writes = model.computations.flatMap(c => c.writes.filter(w => w.sym === sym.id));
        if (writes.length) throw new Error('writing the read-only binding ' + sym.name + ': evaluated code writes only through an action it is passed');
        if (bound.kind === 'action') {
          if (sym.kind !== 'action' || !d || d.k !== 'action' || d.body.length) throw new Error('binding ' + sym.name + ' is not the declared action');
          seen(comp('action', sym.name));
          body.bindings!.push({ name: sym.name, kind: 'action', params: [...bound.params] });
        } else if (sym.kind === 'eq' && bound.kind === 'read') {
          // A structured read binding in TSX syntax: a memo (TSX has no structured signal).
          if (!d || d.k !== 'eq' || sites.has(d)) throw new Error('binding ' + sym.name + ' is not the declared memo');
          const c = seen(comp('memo', sym.name));
          if (c.c.reads.length) throw new Error('binding ' + sym.name + ' is not the declared memo');
          body.bindings!.push({ name: sym.name, kind: bound.kind, type: printType(bound.type) });
        } else {
          if (sym.kind !== 'source' || !d || d.k !== 'source' || sym.question) throw new Error('binding ' + sym.name + ' is not the declared source');
          seen(comp('seed', sym.name));
          body.bindings!.push({ name: sym.name, kind: bound.kind, type: printType(bound.type) });
        }
        return;
      }
      if (sym.kind === 'source') {
        if (!d || d.k !== 'source' || d.key || (d.type && (d.init.k !== 'arr' || d.question))) throw new Error('source shape unsupported: ' + sym.name);
        const writes = model.computations.flatMap(c => c.writes.filter(w => w.sym === sym.id));
        const optimistic = writes.some(w => w.op === 'optimistic'), store = writes.some(w => w.path);
        if (writes.some(w => w.op !== 'write' && w.op !== 'optimistic')) throw new Error(opts.async ? 'refresh/affects target an async memo in plan v2.1: ' + sym.name : 'refresh/affects are outside plan v2');
        if (!!sym.question !== !!d.question) throw new Error('question mismatch');
        if (sym.question !== optimistic) throw new Error(optimistic ? 'an optimistic source must be derived (createOptimistic(fn))' : 'async questions are outside plan v2');
        if (optimistic && store) throw new Error('optimistic stores are outside plan v2');
        const seedComp = comp(sym.question ? 'question' : 'seed', sym.name);
        if (!optimistic && seedComp.reads.length) throw new Error('a signal or store seeded from a snapshot of another source (E-4) is outside plan v2: ' + sym.name);
        // A structured seed (a record or array literal) is a store: RX lowers `source x := {…}` to createStore (ST-1) and
        // TSX's createStore lowers to it, whether or not anything writes a path. A scalar seed is a signal.
        const structured = d.init.k === 'rec' || d.init.k === 'arr';
        if (!optimistic && store && !structured) throw new Error('a path write to a source with a scalar seed is outside plan v2: ' + sym.name);
        if (!optimistic && d.init.k === 'rec' && writes.some(w => !w.path)) throw new Error('a root write to a store is outside plan v2: ' + sym.name);
        const seed = expression(d.init, seen(seedComp), new Map());
        const elementType = d.type ? declaredElement(sym.name, d.type, [...program.decls, ...decl.decls], seed) : undefined;
        body.sources.push({ name: sym.name, kind: optimistic ? 'optimistic' : structured ? 'store' : 'signal', seed,
          ...(elementType ? { elementType } : {}) });
      } else if (sym.kind === 'eq') {
        if (!d || d.k !== 'eq' || d.deferred) throw new Error('memo shape unsupported: ' + sym.name);
        const site = sites.get(d);
        if (d.key) {
          const e = d.e, key = d.key;
          const refuse = () => { throw new Error('memo shape unsupported: ' + sym.name + ' (keyed memo requires map into a record with key ' + key + ')'); };
          const fn = e.k === 'call' && e.f.k === 'id' && e.f.name === 'map' && e.args.length === 2 &&
            !symbols.some(x => x.name === 'map') ? e.args[1] : undefined;
          if (site || fn?.k !== 'fn' || fn.params.length !== 1 || fn.stmts?.length || fn.body.k !== 'rec') refuse();
          else {
            const fields = fn.body.fields.flatMap(f => 'key' in f ? [f.key] : []);
            if (fields.length !== fn.body.fields.length || fields.includes('__proto__') ||
              new Set(fields).size !== fields.length || !fields.includes(key)) refuse();
            const keyField = fn.body.fields.find(f => 'key' in f && f.key === key);
            if (keyField && 'v' in keyField && (keyField.v.k === 'arr' || keyField.v.k === 'rec'))
              throw new Error('keyed map memo ' + sym.name + ': key ' + key + ' must be a scalar');
          }
          body.memos.push({ name: sym.name, value: { op: 'project', key, value: expression(e, seen(comp('keyed', sym.name)), new Map()) } });
        } else if (asyncNames.has(sym.name) && d.e.k === 'await') {
          // v2.1: an async memo, the whole value one awaited host call (R-1): Solid's createMemo(() => host(…args)).
          if (d.e.init || d.e.stream) throw new Error('an async memo is await host(…), without a first-paint value or a stream: ' + sym.name);
          body.memos.push({ name: sym.name, await: host(d.e.e, seen(comp('memo', sym.name)), new Map()) });
          v21 = true;
        } else if (site) {
          body.memos.push({ name: sym.name, value: evalNode({ op: 'eval' as const }, site, seen(comp('memo', sym.name)), new Map(), { type: site.options.type! }) as Expression });
        } else body.memos.push({ name: sym.name, value: expression(d.e, seen(comp('memo', sym.name)), new Map()) });
      } else if (sym.kind === 'action') {
        if (!d || d.k !== 'action') throw new Error('action shape missing');
        const locals: Locals = new Map();
        for (const p of d.params) {
          if (symbols.some(x => x.name === p)) throw new Error('a parameter shadows a resolved name: ' + p);
          locals.set(p, { op: 'local', name: p });
        }
        body.actions.push({ name: sym.name, params: [...d.params], steps: steps(d.body, seen(comp('action', sym.name)), locals, true) });
      } else if (sym.kind !== 'props') throw new Error('unsupported resolved symbol ' + sym.kind);
    });
    for (const sym of symbols.filter(s => s.region === region.id)) declare(sym, decl.decls.find(d => 'name' in d && d.name === sym.name));
    const unsupported = decl.decls.find(d => d.k !== 'source' && d.k !== 'eq' && d.k !== 'action' && d.k !== 'typedecl');
    if (unsupported) refuse('unsupported component declaration', unsupported);

    // ------------------------------------------------------------- markup, in checker walk order
    const inside = (r: number): boolean => r === region.id || (model.regions.find(x => x.id === r)?.parent !== undefined && inside(model.regions.find(x => x.id === r)!.parent!));
    const walk = model.computations.filter(c => (c.kind === 'reader' || c.kind === 'handler' || c.kind === 'prop') && inside(c.region));
    let next = 0;
    const take = (kind: string, at: RegExp, r: number, node: object): Comp => {
      const c = walk[next++];
      if (!c || c.kind !== kind || !at.test(c.at ?? '') || c.region !== r) throw new Error('markup ' + kind + ' absent from CP-6 at ' + at);
      computationSource.set(c, node);
      return c;
    };
    const at = (tag: string, name: string) => new RegExp('^' + (tag + ' ' + name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
    const opened = new Map<string, number>();
    const child = (parent: number, kind: 'then' | 'else' | 'for' | 'loading' | 'errored' | 'children', name?: string): number => {
      const key = parent + ' ' + kind + ' ' + (name ?? ''), n = opened.get(key) ?? 0;
      const r = model.regions.filter(x => x.parent === parent && x.kind === kind && (name === undefined || x.name === name))[n];
      if (!r) throw new Error(kind + ' region absent from CP-6');
      opened.set(key, n + 1);
      return r.id;
    };
    // A handler's body: plain steps, or an action RX infers (AC-1b) or an inline action, lifted. `params` are the
    // callback's parameters, bound as locals of its steps.
    const handlerSteps = (c: Comp, e: Extract<Expr, { k: 'fn' }>, locals: Locals): Step[] => {
      const s = seen(c);
      const stmts: Stmt[] = e.stmts ?? [{ k: 'expr', e: e.body }];
      if (stmts.length === 1 && stmts[0].k === 'action') {
        // An inline action (TSX action(function* () { … }) at the binding): a nested CP-6 action computation.
        const ac = model.computations.find(x => x.kind === 'action' && x.in === c.id);
        if (!ac) throw new Error('inline action absent from CP-6');
        computationSource.set(ac, stmts[0]);
        return [lift(stmts[0].body, seen(ac))];
      }
      if (actionInference(stmts).trigger) return [lift(stmts, s)];
      return steps(stmts, s, locals, false);
    };
    const handler = (tag: string, a: { name: string; e: Expr }, r: number, locals: Locals): { name: string; steps: Step[]; param?: string } => {
      if (!/^on[A-Z]/.test(a.name) || a.e.k !== 'fn' || (a.e.params.length && !opts.compose)) throw new Error('attributes other than parameterless event handlers are outside plan v2: ' + a.name);
      const c = take('handler', at(tag, a.name), r, a);
      // v2.3: an event handler may take the event (`(e) => …`). One that uses it is a plain handler.
      if (a.e.params.length) {
        v23 = true;
        if (mentions(a.e, new Set(a.e.params))) {
          const param = a.e.params[0];
          if (a.e.params.length > 1) throw new Error('an event handler takes one event: ' + tag + ' ' + a.name);
          if (model.symbols.some(x => x.name === param) || locals.has(param)) throw new Error('an event parameter shadows a resolved name: ' + param);
          const stmts: Stmt[] = a.e.stmts ?? [{ k: 'expr', e: a.e.body }];
          if (stmts.length === 1 && stmts[0].k === 'action' || actionInference(stmts).trigger) throw new Error('a handler that reads its event is a plain handler: call an action with what it reads (' + tag + ' ' + a.name + ')');
          const event: Expression = { op: 'local', name: param };
          return { name: a.name, param, steps: steps(stmts, seen(c), new Map(locals).set(param, event), false, event) };
        }
      }
      return { name: a.name, steps: handlerSteps(c, a.e, locals) };
    };
    // An action boundary RX infers (AC-1b) or an inline action: a lifted parameterless action, called by the handler.
    // It may not capture markup locals (a row item) or a callback's parameters: those are refused as unresolved names.
    const lift = (stmts: Stmt[], s: Seen): Step => {
      const name = '$action' + body.actions.length;
      const action = { name, params: [] as string[], steps: [] as Step[] };
      body.actions.push(action);
      action.steps = steps(stmts, s, new Map(), true);
      return { op: 'call', action: name, args: [] };
    };
    const text = (m: Markup, r: number, locals: Locals): View => {
      if (m.k !== 'read') throw new Error('text');
      const site = sites.get(m);
      if (site) return evalNode({ kind: 'eval' as const }, site, seen(take('reader', /^\{…\}$/, r, m)), locals);
      // v2.3: `{props.children}`, whatever the site passed, inserted as given.
      if (m.e.k === 'member' && m.e.p === 'children' && isProps(m.e.o, locals)) {
        propRead(seen(take('reader', /^\{…\}$/, r, m)), 'children');
        useProp('children', 'children');
        return { kind: 'children' };
      }
      // TSX and yield make text coercion explicit ("" + x); a text hole renders ToString(x) anyway .
      // Every leading coercion is dropped: TSX's lowering adds one over an authored `"" + x`, and ToString is idempotent.
      let e = m.e;
      while (e.k === 'bin' && e.op === '+' && e.l.k === 'lit' && e.l.v === '') e = e.r;
      // Solid's compiler folds a JSX expression it can evaluate with confidence to static text (createTextNode, never
      // insert), even when a dead branch reads (`(false ? x : "a") + ""`); RX inserts it. Neither is the other's twin.
      if (confident(e, true).ok) return refuse('a text hole with a constant value (Solid\'s compiler folds it to static text) is outside plan v2', m);
      // In an uncoerced TSX hole `{(a() && b()) || c}` Solid's compiler memoizes the `&&` test (transformCondition); a
      // coerced hole and RX's do not. The plan cannot tell them apart, so such a hole is refused (conservatively: any
      // operand that is not a literal or a local counts as dynamic).
      const dynamic = (x: Expr): boolean => x.k === 'lit' ? false : x.k === 'id' ? !locals.has(x.name) : true;
      const memoized = (x: Expr): boolean => x.k === 'bin' && (x.op === '&&' ? dynamic(x.l) && dynamic(x.r) : x.op === '||' && memoized(x.l));
      if (memoized(e)) return refuse('a text hole whose value has `&&` on its `||` spine (Solid\'s compiler memoizes its test in a TSX hole) is outside plan v2', e);
      return { kind: 'text', value: expression(e, seen(take('reader', /^\{…\}$/, r, m)), locals) };
    };
    // v2.3: an application of another component of the module. Its arguments, in source order: values (CP-6 `prop`
    // computations), callbacks, actions and function props passed on (`handler` computations); then its children, in the
    // region CP-6 opens for every application.
    const application = (m: Extract<Markup, { k: 'el' }>, r: number, locals: Locals): View => {
      if (!others.some(d => d.name === m.tag)) throw new Error('<' + m.tag + '> is not a component of this module');
      const names = new Set<string>();
      const props = m.attrs.map((a): PropArg => atSource(a, () => {
        if (names.has(a.name)) throw new Error('a repeated prop ' + m.tag + ' ' + a.name);
        names.add(a.name);
        if (a.name === 'children') throw new Error('children are passed as the children of <' + m.tag + '>');
        if (/^on[A-Z:]/.test(a.name)) {
          const c = take('handler', at(m.tag, a.name), r, a);
          if (a.e.k === 'fn') {
            const params = a.e.params;
            for (const p of params) if (symbols.some(x => x.name === p) || locals.has(p)) throw new Error('a parameter shadows a resolved name: ' + p);
            return { name: a.name, handler: { params: [...params], steps: handlerSteps(c, a.e, new Map([...locals, ...params.map(p => [p, { op: 'local', name: p }] as [string, Expression])])) } };
          }
          if (a.e.k === 'id' && !locals.has(a.e.name) && symbols.find(x => x.name === (a.e as { name: string }).name)?.kind === 'action') { seen(c); return { name: a.name, action: a.e.name }; }
          if (a.e.k === 'member' && isProps(a.e.o, locals)) { propRead(seen(c), a.e.p); useProp(a.e.p, 'function'); return { name: a.name, forward: a.e.p }; }
          throw new Error('a function prop is a callback, an action or a function prop passed on: ' + m.tag + ' ' + a.name);
        }
        const c = take('prop', at(m.tag, a.name), r, a);
        if (a.e.k === 'fn') throw new Error('a function-valued prop other than an on* handler (a render prop) is outside plan v2.3: ' + m.tag + ' ' + a.name);
        return { name: a.name, value: expression(a.e, seen(c), locals) };
      }));
      const kids = child(r, 'children', m.tag);
      const children = markup(m.children, kids, locals);
      v23 = true;
      return { kind: 'component', name: m.tag, props, ...(children.length ? { children } : {}) };
    };
    const markup = (ms: Markup[], r: number, locals: Locals): View[] => {
      const out: View[] = [];
      for (const [i, m] of ms.entries()) atSource(m, () => {
        const add = (v: View) => { viewSource.set(v, m); out.push(v); };
        if (m.k === 'text') {
          // Adjacent static text renders as its concatenation; the RX parser may split it where JSX does not.
          const last = out.at(-1);
          if (i > 0 && ms[i - 1].k === 'text' && last?.kind === 'text' && last.value.op === 'literal')
            last.value = { op: 'literal', value: String(last.value.value) + m.s };
          else add({ kind: 'text', value: { op: 'literal', value: m.s } });
        } else if (m.k === 'read') add(text(m, r, locals));
        else if (m.k === 'el') {
          if (opts.compose && /^[A-Z]/.test(m.tag)) { add(application(m, r, locals)); return; }
          if (!/^[a-z][a-z0-9]*$/.test(m.tag)) throw new Error('only host elements are supported: ' + m.tag);
          const names = new Set<string>();
          const attrs: Attr[] = m.attrs.map(a => atSource(a, () => {
            if (names.has(a.name)) throw new Error('a repeated attribute ' + m.tag + ' ' + a.name);
            names.add(a.name);
            if (/^on[A-Z:]/.test(a.name) || !opts.compose) return handler(m.tag, a, r, locals);
            // v2.3: a value attribute, a CP-6 reader at `tag name`.
            if (a.name === 'ref') throw new Error('ref is outside plan v2.3');
            const c = take('reader', at(m.tag, a.name), r, a);
            return { name: a.name, value: expression(a.e, seen(c), locals) };
          }));
          const children = markup(m.children, r, locals);
          if (attrs.some(a => 'value' in a)) { v23 = true; add({ kind: 'element', tag: m.tag, attrs, events: [], children }); }
          else add({ kind: 'element', tag: m.tag, events: attrs as { name: string; steps: Step[]; param?: string }[], children });
        } else if (m.k === 'mif') {
          if (m.tDecls.length || m.fDecls.length) throw new Error('branch declarations are outside plan v2');
          const when = expression(m.c, seen(take('reader', /^if$/, r, m)), locals);
          const children = markup(m.t, child(r, 'then'), locals);
          // CP-6 opens an else region for every if, with or without an else branch.
          const fallback = markup(m.f, child(r, 'else'), locals);
          add({ kind: 'show', when, children, fallback });
        } else if (m.k === 'mfor') {
          if (m.decls.length) throw new Error('row declarations are outside plan v2');
          if (symbols.some(x => x.name === m.name)) throw new Error('a row item shadows a resolved name: ' + m.name);
          const each = expression(m.xs, seen(take('reader', /^for$/, r, m)), locals);
          const rows = new Map(locals).set(m.name, { op: 'local', name: m.name });
          add({ kind: 'for', each, item: m.name, key: 'identity', children: markup(m.body, child(r, 'for'), rows) });
        } else if ((m.k === 'loading' || m.k === 'errored') && opts.async) {
          // v2.1: CP-6 walks the fallback in the enclosing region, then the content in the boundary's own region.
          if (m.decls.length) throw new Error(m.k + ' declarations are outside plan v2.1');
          if (m.k === 'loading' && m.on) throw new Error('loading on(…) is outside plan v2.1');
          if (m.k === 'errored' && m.classes) throw new Error('typed errored boundaries are outside plan v2.1');
          // The error is not bound: a fallback that reads it is refused (it fails to resolve), as a catch's is.
          if (m.k === 'errored' && m.errName && (locals.has(m.errName) || symbols.some(x => x.name === m.errName)))
            throw new Error('an errored fallback\'s error name shadows a resolved name: ' + m.errName);
          const fallback = markup(m.fallback, r, locals);
          add({ kind: m.k, fallback, children: markup(m.body, child(r, m.k), locals) });
          v21 = true;
        } else throw new Error('unsupported markup ' + m.k);
      });
      return out;
    };
    // Solid's compiler lowers text in a component position (the markup, a Show branch, a For row) to a string or a memo,
    // not to a text node in a template; the consumers mirror the compiler only for elements, Show and For there.
    const position = (vs: View[]) => {
      const text = vs.find(v => v.kind === 'text');
      if (text) refuse('text directly in a component position (the markup, a Show branch, a For row) is outside plan v2', viewSource.get(text) ?? decl);
      // The compiler lowers a child there differently from an element's; eval sites are element children.
      const evaluated = vs.find(v => v.kind === 'eval');
      if (evaluated) refuse('an eval site directly in a component position (the markup, a Show branch, a For row) is outside plan v2: make it an element child', viewSource.get(evaluated) ?? decl);
      const children = vs.find(v => v.kind === 'children');
      if (children) refuse('props.children directly in a component position is outside plan v2.3: make it an element child', viewSource.get(children) ?? decl);
      for (const v of vs) visit(v);
    };
    const visit = (v: View): void => {
      if (v.kind === 'element') v.children.forEach(visit);
      else if (v.kind === 'show') { position(v.children); position(v.fallback); }
      else if (v.kind === 'for') position(v.children);
      else if (v.kind === 'loading' || v.kind === 'errored') { position(v.children); position(v.fallback); }
      // A component's children are a component position, except one text child: the compiler passes its value as the
      // children prop itself (a string, or a getter).
      else if (v.kind === 'component' && v.children && !(v.children.length === 1 && v.children[0].kind === 'text')) position(v.children);
    };
    body.markup = markup(decl.view, region.id, new Map());
    position(body.markup);
    // Check member *types* independently of bounds. A replacement may
    // obscure a list's size without making its length an assignable field.
    const typed = (pathSites.length || searches.length)
      ? typePlan({ version: 2, component: decl.name, hosts, ...body }, actionParameterTypes(decl.decls))
      : undefined;
    if (typed) for (const site of pathSites) atSource(site, () => {
      const root = typed.names.get(site.target.name);
      let t = root?.kind === 'store' ? root.type : undefined;
      // A heterogeneous seed may have no inferred item type. Its literal
      // containers still tell us which paths are arrays and which are records.
      let seed = body.sources.find(s => s.name === site.target.name)?.seed;
      for (const part of site.target.path) {
        const key = typeof part === 'string' ? { ok: true, v: part } : confident(part, true);
        if (t?.k === 'record' || seed?.op === 'object') {
          t = key.ok && t?.k === 'record' ? t.fields.find(([field]) => field === String(key.v))?.[1] : undefined;
          seed = key.ok && seed?.op === 'object' ? seed.fields.find(f => f.key === String(key.v))?.value : undefined;
          continue;
        }
        if (key.ok && key.v === 'length' && (t?.k === 'array' || seed?.op === 'array'))
          throw new Error('array length writes are not supported');
        if (typeof part !== 'string' && key.ok && (typeof key.v !== 'number' || key.v < 0))
          throw new Error('store path is sparse or missing');
        t = t?.k === 'array' ? t.item : undefined;
        seed = seed?.op === 'array' && key.ok && typeof key.v === 'number' && !seed.items.some(x => x.op === 'spread')
          ? seed.items[key.v] : undefined;
      }
    });
    for (const source of body.sources) if (source.kind === 'store')
      checkStorePaths(source.seed, writesBySource.get(source.name) ?? []);
    if (typed && searches.length) {
      if (typed.errors.some(e => e.endsWith('includes on an array is not supported; only string includes')))
        throw new Error('includes on an array is not supported; only string includes');
      if (searches.some(e => !typed.stringSearches.has(e)))
        throw new Error('includes requires a proven string receiver and string argument');
    }
    if (next !== walk.length) throw new Error('CP-6 has markup computations the plan does not encode');
    const missing = model.computations.filter(c => c.region === region.id || inside(c.region)).filter(c => !used.some(u => u.c === c));
    if (missing.length) throw new Error('CP-6 computations absent from the plan: ' + missing.map(c => c.kind + ':' + (c.name ?? c.at)).join(', '));
    return body;
  });

  const main = build(entry, true);
  const built: Component[] = others.map(d => { const b = build(d, false); return { name: d.name, props: b.props, sources: b.sources, memos: b.memos, actions: b.actions, markup: b.markup }; });
  finish();
  lowerWholeLists([{ name: entry.name, ...main }, ...built], {
    enabled: !!opts.listOps, provisional,
    warn: (step, message) => warn(message, stepSource.get(step)),
    refuse: (step, message) => refuse(message, stepSource.get(step)),
  });
  // Only the components the entry applies, directly or not, in declaration order.
  const reached = built.length ? checkApplications(entry.name, main.markup, built, (site, run) => atSource(viewSource.get(site) ?? entry, run)) : new Set<string>();
  const components = built.filter(c => reached.has(c.name));
  const plan: Plan = { version: 2, component: entry.name, hosts, ...(main.bindings ? { bindings: main.bindings } : {}), sources: main.sources, memos: main.memos, actions: main.actions, markup: main.markup };
  if (evalNodes.length) atSource(entry, () => deriveInterfaces(plan, entry.decls, evalNodes, (site, run) => atSource(site.code, run)));
  if (v21) plan.version = 2.1;
  if (v23 || components.length) plan.version = 2.3;
  if (components.length) plan.components = components;
  return plan;
}

/** v2.3: true when `x` (an RX AST) mentions any of `names` as an identifier. */
function mentions(x: unknown, names: Set<string>): boolean {
  if (Array.isArray(x)) return x.some(y => mentions(y, names));
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  if (o.k === 'id' && typeof o.name === 'string' && names.has(o.name)) return true;
  return Object.values(o).some(y => mentions(y, names));
}

/** v2.3: every site passes what its component reads (a value prop a value, a function prop a callback, an action or a
 *  function prop passed on, and children when it reads them), and no component applies itself, directly or not.
 *  Returns the names of the components the entry reaches. */
function checkApplications(entry: string, markup: View[], components: Component[], atSite: (site: View, run: () => void) => void): Set<string> {
  const byName = new Map(components.map(c => [c.name, c]));
  const applied = (vs: View[], out: Extract<View, { kind: 'component' }>[] = []) => {
    for (const v of vs) {
      if (v.kind === 'component') { out.push(v); applied(v.children ?? [], out); }
      else if (v.kind === 'element' || v.kind === 'for') applied(v.children, out);
      else if (v.kind === 'show' || v.kind === 'loading' || v.kind === 'errored') { applied(v.children, out); applied(v.fallback, out); }
    }
    return out;
  };
  const visiting: string[] = [];
  const done = new Set<string>();
  const visit = (name: string, vs: View[]) => {
    if (visiting.includes(name)) throw new Error('recursive components are outside plan v2.3: ' + [...visiting, name].join(' -> '));
    if (done.has(name)) return;
    visiting.push(name);
    for (const site of applied(vs)) atSite(site, () => {
      const c = byName.get(site.name)!;
      for (const p of c.props) {
        if (p.kind === 'children') { if (!site.children) throw new Error('<' + c.name + '> reads its children, which a site does not pass'); continue; }
        const arg = site.props.find(a => a.name === p.name);
        if (!arg) throw new Error('<' + c.name + '> reads the prop ' + p.name + ', which a site does not pass');
        if ((p.kind === 'value') !== ('value' in arg)) throw new Error('<' + c.name + '> ' + (p.kind === 'value' ? 'reads the prop ' + p.name + ' as a value, which a site passes as a function' : 'calls the prop ' + p.name + ', which a site passes as a value'));
      }
      visit(c.name, c.markup);
    });
    visiting.pop();
    done.add(name);
  };
  visit(entry, markup);
  return done;
}

/** v2.1: a host's declared result, printed canonically (eval/interface.ts's type grammar; a scalar is its name). */
function hostResult(ret: string): string | undefined {
  try { return printType(parseType(ret)); } catch (e) { if (e instanceof InterfaceError) return undefined; throw e; }
}

function actionParameterTypes(decls: { k: string; name?: string; ptypes?: (string | undefined)[] }[]) {
  return new Map(decls.flatMap(d => d.k === 'action' ? [[d.name!, (d.ptypes ?? []).map(t => TYPES.has(t ?? '') ? t as HostType : undefined)] as const] : []));
}

/** Each eval site's interface is derived from the enclosing plan's types
 *  (plan/types.ts); an interface written at the site must equal it. */
function deriveInterfaces(plan: Plan, decls: { k: string; name?: string; ptypes?: (string | undefined)[] }[], nodes: { node: EvalNode; site: EvalSite }[], atSite: (site: EvalSite, run: () => void) => void) {
  const typed = typePlan(plan, actionParameterTypes(decls));
  const sourceKind = new Map(plan.sources.map(s => [s.name, s.kind]));
  for (const { node, site } of nodes) atSite(site, () => {
    const ds: BindingDecl[] = node.bindings.map(b => {
      const host = plan.hosts.find(h => h.name === b.target);
      if (host) return { name: b.name, kind: 'host', params: [...host.params], returns: host.returns, ...(host.pure ? { pure: true as const } : {}) };
      const t = typed.names.get(b.target);
      if (!t) throw new Error('eval binding ' + b.name + ': the type of ' + b.target + ' cannot be derived (' + (typed.errors.join('; ') || 'untyped') + ')');
      if (t.kind === 'action') return { name: b.name, kind: 'action', params: t.params.map(p => p.k as HostType) };
      return { name: b.name, kind: sourceKind.get(b.target) === 'store' ? 'store' : 'read', type: t.type };
    });
    if (site.options.interface !== undefined && !sameInterface(parseInterface(site.options.interface), ds))
      throw new Error('eval: the interface written at the site differs from the one derived from ' + plan.component + ':\n' + printInterface(ds));
    node.interface = site.derived = printInterface(ds);
  });
}
