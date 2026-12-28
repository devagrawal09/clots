import ts from "typescript";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { checkModules } from "#rx/src/check.ts";
import { loadModules } from "#rx/src/modules.ts";
import { PRELUDE, projectModules } from "#rx/types/project.ts";
import type { Decl, Expr, Markup, Program, Stmt } from "#rx/src/ast.ts";
import type { Plan, Type } from "./schema.ts";
import { ProjectionMap, unwrap } from "./projection-map.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const path = join(root, "__clots_entry.rx.tsx");
const prelude = join(root, "__prelude.ts");
const supplement = join(root, "__clots_prelude.d.ts");
// The pinned runtime/checker include indexOf; its TS projection omits the prelude entry.
const indexOf = `declare function indexOf<T>(xs: readonly T[], test: (x: T) => unknown): number;`;
const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.Preserve, jsxImportSource: "@solidjs/web", allowImportingTsExtensions: true,
  strict: true, noImplicitAny: false, noEmit: true, skipLibCheck: true, types: [],
};
const unknown: Type = { kind: "unknown" };
const bool: Type = { kind: "boolean" };
const empty: Type = { kind: "void" };

function record(entries: Iterable<readonly [string, Type]>): Type {
  return { kind: "record", fields: Object.fromEntries(entries) };
}

export function readPlan(entry: string, read: (path: string) => string): Plan {
  if (!entry.endsWith(".rx") || entry.endsWith(".d.rx")) throw new Error(`${entry}: rx-entry-required`);
  const set = loadModules(entry, p => p === entry ? read(p) : undefined);
  const original = set.programs.get(entry);
  if (!original) throw new Error(`${entry}: missing-rx-entry`);
  validate(entry, original);
  const { diags } = checkModules(set);
  if (diags.length) throw new Error(diags.map(d => `${d.file ?? entry}:${d.line}: ${d.code}: ${d.msg}`).join("\n"));
  const { code, lines } = projectModules(set)[0];
  const first = new ProjectionMap(ts.createSourceFile(path, code, ts.ScriptTarget.ES2022, true), original);
  type Edit = { start: number; end: number; text: string };
  const edits: Edit[] = [];
  for (const action of first.actions) {
    // At this milestone actions cannot suspend, so their checked result is the direct
    // result of the body, including when a caller passes the action as a callback.
    const token = action.modifiers?.find(m => m.kind === ts.SyntaxKind.AsyncKeyword);
    if (token) edits.push({ start: token.getStart(), end: token.end, text: "" });
  }
  const annotations = new Map<Decl, string>();
  const seen = new Set<string>();
  const host = ts.createCompilerHost(options);
  const originalGetSource = host.getSourceFile.bind(host);
  const cache = new Map<string, ts.SourceFile>();
  let projected = code;
  host.getSourceFile = (f, version, onError) => {
    if (f === path) return ts.createSourceFile(f, projected, version, true);
    if (f === prelude) return ts.createSourceFile(f, PRELUDE, version, true);
    if (f === supplement) return ts.createSourceFile(f, indexOf, version, true);
    if (cache.has(f)) return cache.get(f);
    const sf = originalGetSource(f, version, onError);
    if (sf) cache.set(f, sf);
    return sf;
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = f => f === path || f === prelude || f === supplement || fileExists(f);
  // Keep projection line numbers stable: annotations stay on the same line.
  for (let i = 0; ; i++) {
    const patches = edits.slice();
    for (const [d, n] of first.components) {
      const annotation = annotations.get(d);
      const type = n.parameters[0].type;
      if (annotation && type) patches.push({ start: type.getStart(), end: type.end, text: annotation });
    }
    projected = patches.sort((a, b) => b.start - a.start).reduce(
      (s, p) => s.slice(0, p.start) + p.text + s.slice(p.end), code,
    );
    const program = ts.createProgram([path, prelude, supplement], options, host);
    const sf = program.getSourceFile(path)!;
    const map = new ProjectionMap(sf, original);
    const checker = program.getTypeChecker();
    const components = new Map<ts.Symbol | undefined, Decl>();
    const owners = new Map<ts.Node, Decl>();
    for (const [d, f] of map.components) {
      components.set(checker.getSymbolAtLocation(f.name!), d);
      owners.set(f, d);
    }
    const sites = new Map<Decl, ts.JsxOpeningLikeElement[]>();
    const calls = new Map<Decl, Set<Decl>>();
    for (const site of map.sites.values()) {
      const d = components.get(checker.getSymbolAtLocation(site.tagName));
      if (!d) continue;
      const list = sites.get(d) ?? [];
      list.push(site);
      sites.set(d, list);
      for (let parent: ts.Node | undefined = site.parent; parent; parent = parent.parent) {
        const owner = owners.get(parent);
        if (!owner) continue;
        const used = calls.get(owner) ?? new Set();
        used.add(d); calls.set(owner, used);
        break;
      }
    }
    if (!i) rejectCycles(entry, calls);

    // Untyped RX props have no annotation in the upstream projection. Feed the
    // checker's types at each JSX application back into the unchecked parameter.
    // Recheck until nested component applications stop revealing new bindings.
    let changed = false;
    for (const [d, f] of map.components) {
      if (d.propsType) continue;
      const uses = sites.get(d);
      if (!uses?.length) continue;
      const fields = new Map<string, { types: Set<string>; count: number }>();
      for (const site of uses) {
        for (const [name, init] of supplied(site)) {
          const t = init ? checker.getBaseTypeOfLiteralType(checker.getTypeAtLocation(init)) : undefined;
          if (t && isDOM(t)) throw new Error(`${entry}: dom-handle: ${name}`);
          const text = init ? typeText(checker, t!, f) : name === "children" ? "View" : "boolean";
          const field = fields.get(name) ?? { types: new Set(), count: 0 };
          field.types.add(text);
          field.count++;
          fields.set(name, field);
        }
      }
      const next = "{ " + [...fields].map(([name, field]) => {
        const optional = field.count < uses.length ? "?" : "";
        const concrete = [...field.types].filter(t => t !== "any" && t !== "unknown");
        const alternatives = [...new Set(concrete.length ? concrete : field.types)].sort();
        return `${JSON.stringify(name)}${optional}: ${alternatives.map(t => `(${t})`).join(" | ")}`;
      }).join("; ") + " }";
      if (next !== annotations.get(d)) {
        changed = true;
        annotations.set(d, next);
      }
    }
    if (changed) {
      const key = JSON.stringify([...annotations.values()]);
      if (seen.has(key) || i > map.components.size * 2 + 4) throw new Error(`${entry}: unresolved-component-props`);
      seen.add(key);
      continue;
    }

    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length) throw new Error(diagnostics.map(d => {
      const line = d.file === sf && d.start !== undefined ? lines[sf.getLineAndCharacterOfPosition(d.start).line] : undefined;
      return `${entry}${line ? `:${line}` : ""}: TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
    }).join("\n"));
    const order = new Map([...map.values].map(([key, node]) => [key, node.pos] as const));
    return { entry, modules: set.programs, order, types: collectTypes(entry, map, checker, components) };
  }
}

function supplied(site: ts.JsxOpeningLikeElement): Map<string, ts.Expression | undefined> {
  const out = new Map<string, ts.Expression | undefined>();
  for (const p of site.attributes.properties) if (ts.isJsxAttribute(p)) {
    const init = p.initializer;
    out.set(p.name.getText(), init && ts.isJsxExpression(init) ? init.expression : undefined);
  }
  if (ts.isJsxOpeningElement(site) && ts.isJsxElement(site.parent) && site.parent.children.some(n => !ts.isJsxText(n))) out.set("children", undefined);
  return out;
}

function typeText(checker: ts.TypeChecker, t: ts.Type, scope: ts.Node) {
  return checker.typeToString(t, scope, ts.TypeFormatFlags.NoTruncation).replace(/\n/g, " ");
}

function rejectCycles(entry: string, calls: Map<Decl, Set<Decl>>) {
  const active = new Set<Decl>();
  const done = new Set<Decl>();
  function visit(d: Decl) {
    if (active.has(d)) throw new Error(`${entry}:${d.line}: recursive-component: ${"name" in d ? d.name : d.k}`);
    if (done.has(d)) return;
    active.add(d);
    calls.get(d)?.forEach(visit);
    active.delete(d);
    done.add(d);
  }
  calls.forEach((_, d) => visit(d));
}

function isView(t: ts.Type): boolean {
  return !!t.aliasSymbol?.declarations?.some(d => {
    const f = d.getSourceFile().fileName;
    return f === prelude && t.aliasSymbol?.name === "View" ||
      /[/\\]@solidjs[/\\]web[/\\].*[/\\]jsx\.d\.ts$/.test(f) && t.aliasSymbol?.name === "Element";
  });
}

function isDOM(t: ts.Type): boolean {
  if (isView(t)) return false;
  if (t.isUnionOrIntersection()) return t.types.some(isDOM);
  return !!t.getSymbol()?.declarations?.some(d => /[/\\]lib\.dom(?:\.iterable)?\.d\.ts$/.test(d.getSourceFile().fileName));
}

function collectTypes(entry: string, map: ProjectionMap, c: ts.TypeChecker, comps: Map<ts.Symbol | undefined, Decl>) {
  const types = new Map<object, Type>();
  const active = new Set<ts.Type>();
  const cache = new Map<ts.Type, Type>();
  const at = (n: ts.Node) => c.getTypeAtLocation(n);

  function signature(s: ts.Signature, n: ts.Node): Type {
    return { kind: "fn", params: s.parameters.map(p => convert(c.getTypeOfSymbolAtLocation(p, n), n)), result: convert(s.getReturnType(), n) };
  }

  function convert(t: ts.Type, n: ts.Node): Type {
    const inCache = cache.get(t);
    if (inCache) return inCache;
    if (active.has(t)) return unknown;
    active.add(t);
    try {
      const result = shape(t, n);
      cache.set(t, result);
      return result;
    } finally { active.delete(t); }
  }

  function shape(t: ts.Type, n: ts.Node): Type {
    if (isView(t)) return unknown; // markup belongs to caller regions, not data records
    if (t.flags & ts.TypeFlags.NumberLike) return { kind: "number" };
    if (t.flags & ts.TypeFlags.StringLike) return { kind: "string" };
    if (t.flags & ts.TypeFlags.BooleanLike) return bool;
    if (t.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Null)) return empty;
    if (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never | ts.TypeFlags.TypeParameter)) return unknown;
    if (t.isUnion()) {
      const missing = t.types.filter(x => !!(x.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Null)));
      const present = t.types.filter(x => !missing.includes(x));
      const item = combine(present.map(x => convert(x, n)));
      return missing.length && present.length ? { kind: "optional", item } : present.length ? item : empty;
    }
    if (c.isArrayType(t) || c.isTupleType(t)) {
      return { kind: "array", item: combine(c.getTypeArguments(t as ts.TypeReference).map(a => convert(a, n))) };
    }
    const sigs = t.getCallSignatures();
    if (sigs.length === 1) return signature(sigs[0], n);
    if (sigs.length || !(t.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) || c.getIndexInfosOfType(t).length || isDOM(t)) return unknown;
    if (t.getConstructSignatures().length || t.getSymbol()?.declarations?.some(ts.isClassDeclaration)) return unknown;
    return record(c.getPropertiesOfType(t).map(p => [p.getName(), convert(c.getTypeOfSymbolAtLocation(p, n), n)]));
  }

  for (const [key, n] of map.values) {
    const t = at(n);
    const e = key as Expr;
    let type = ts.isJsxAttribute(n) ? bool : convert(t, n);
    if (map.expressions.has(e)) {
      const x = n as ts.Expression;
      // An empty array has no item evidence of its own. Use its contextual TS
      // element type where present (typed source, function return, write, etc.).
      if ((type.kind === "array" && type.item.kind === "unknown") || type.kind === "void") {
        const context = c.getContextualType(x);
        if (context) {
          const ct = convert(context, n);
          if (ct.kind === type.kind || ct.kind === "optional") type = ct;
        }
      }
      if (e.k === "fn" && e.stmts) types.set(e.body, empty); // upstream synthetic tail
      if (isDOM(t)) throw new Error(`${entry}: dom-handle: ${n.getText()}`);
    }
    if (ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) {
      const symbol = c.getSymbolAtLocation(n.name);
      if (symbol) type = convert(c.getDeclaredTypeOfSymbol(symbol), n);
    }
    if ((key as Decl).k === "source" && type.kind === "unknown") {
      throw new Error(`${entry}: unknown-type: ${(key as Extract<Decl, {k: "source"}>).name}`);
    }
    types.set(key, type);
  }
  for (const [e, n] of map.expressions) if (e.k === "call" && ts.isCallExpression(n)) {
    const sig = c.getResolvedSignature(n);
    if (sig) {
      const fn = signature(sig, n);
      const callee = types.get(e.f);
      // Keep the absence bit of an optional callable as well as its instantiated signature.
      types.set(e.f, callee?.kind === "optional" ? { kind: "optional", item: fn } : fn);
    }
  }
  for (const [e, site] of map.sites) if (comps.has(c.getSymbolAtLocation(site.tagName))) {
    types.set(e, record([...supplied(site)].map(([name, init]) =>
      [name, init ? convert(at(unwrap(init)), init) : name === "children" ? unknown : bool])));
  }
  return types;
}

function combine(ts: Type[]): Type {
  if (!ts.length) return unknown;
  const first = ts[0];
  if (ts.every(t => t.kind === "array")) return { kind: "array", item: combine(ts.flatMap(t => t.kind === "array" ? [t.item] : [])) };
  if (ts.every(t => t.kind === "record")) {
    const keys = new Set(ts.flatMap(t => Object.keys(t.fields)));
    return record([...keys].map(k => {
      const values = ts.flatMap(t => Object.hasOwn(t.fields, k) ? [t.fields[k]] : []);
      const item = combine(values);
      return [k, values.length < ts.length && item.kind !== "optional" ? { kind: "optional", item } : item];
    }));
  }
  return ts.every(t => JSON.stringify(t) === JSON.stringify(first)) ? first : unknown;
}

function validate(entry: string, p: Program) {
  let line = 1;
  const refuse = (feature: string, name?: string) => {
    throw new Error(`${entry}:${line}: unsupported ${feature}${name ? `: ${name}` : ""}`);
  };
  const expr = (e: Expr): void => {
    switch (e.k) {
      case "lit": case "id": break;
      case "un": case "peek": case "spread": expr(e.e); break;
      case "bin": expr(e.l); expr(e.r); break;
      case "if": expr(e.c); expr(e.t); expr(e.f); break;
      case "tpl": e.parts.forEach(p => { if (typeof p !== "string") expr(p); }); break;
      case "member": expr(e.o); break;
      case "index": expr(e.o); expr(e.i); break;
      case "call":
        if (e.f.k === "id" && e.f.name === "eval") refuse("runtime-eval", "eval");
        expr(e.f); e.args.forEach(expr); break;
      case "arr": e.items.forEach(expr); break;
      case "rec": e.fields.forEach(f => expr("spread" in f ? f.spread : f.v)); break;
      case "fn": if (e.stmts) stmts(e.stmts); else expr(e.body); break;
      default: refuse(e.k);
    }
  };
  const stmts = (ss: Stmt[]) => ss.forEach(s => {
    switch (s.k) {
      case "let": case "expr": expr(s.e); break;
      case "return": if (s.e) expr(s.e); break;
      case "action": stmts(s.body); break;
      case "sif": expr(s.c); stmts(s.t); stmts(s.f); break;
      case "write":
        if (s.target.ctx) refuse("context-write", s.target.name);
        s.target.path.forEach(p => { if (typeof p !== "string") expr(p); });
        expr(s.e); break;
      default: refuse(s.k);
    }
  });
  const decls = (ds: Decl[]) => ds.forEach(d => {
    line = d.line;
    switch (d.k) {
      case "typedecl": break;
      case "source": if (d.question) refuse("standing-question", d.name); expr(d.init); break;
      case "eq": if (d.deferred) refuse("deferred-memo", d.name); expr(d.e); break;
      case "fn":
        if (d.params.some(p => p.ref)) refuse("ref-parameter", d.name);
        decls(d.decls); expr(d.tail); break;
      case "action": stmts(d.body); break;
      case "component": decls(d.decls); view(d.view); break;
      case "import": refuse("module-import", d.from); break;
      default: refuse(d.k, "name" in d ? d.name : undefined);
    }
  });
  const view = (ms: Markup[]): void => ms.forEach(m => {
    line = m.line ?? line;
    switch (m.k) {
      case "text": break;
      case "read": expr(m.e); break;
      case "el":
        for (const a of m.attrs) {
          if (/^[a-z]/.test(m.tag) && a.name === "ref") refuse("dom-handle", a.name);
          if (/^[a-z]/.test(m.tag) && /^on(?::)?(?:drag|drop)/i.test(a.name)) refuse("browser-drag-payload", a.name);
          expr(a.e);
        }
        view(m.children); break;
      case "mif": expr(m.c); decls(m.tDecls); view(m.t); decls(m.fDecls); view(m.f); break;
      case "mfor": expr(m.xs); decls(m.decls); view(m.body); break;
      default: refuse(m.k);
    }
  });
  decls(p.decls); view(p.view);
}
