import ts from "typescript";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { checkModules } from "#rx/src/check.ts";
import { loadModules } from "#rx/src/modules.ts";
import { PRELUDE, projectModules, type Projected } from "#rx/types/project.ts";
import type { Decl, Expr, Markup, Program, Stmt } from "#rx/src/ast.ts";
import type { Plan, Type } from "./schema.ts";
import { ProjectionMap, unwrap } from "./projection-map.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
// The pinned runtime/checker include indexOf; its TS projection omits the prelude entry.
const indexOf = `declare function indexOf<T>(xs: readonly T[], test: (x: T) => unknown): number;`;
const THEME_FIELDS = ["bg", "surface", "border", "text", "muted", "subtle", "accent"];
const STYLE_FIELDS = new Set([
  "direction", "scroll", "w", "h", "gap", "radius", "minW", "minH", "maxW", "maxH", "borderWidth", "opacity",
  "align", "justify", "pad", "bg", "hoverBg", "pressedBg", "border", "color", "font",
]);
const NATIVE_STYLE = `
type ClotsColor = { r: number; g: number; b: number; a: number };
type ClotsStyle = {
  w?: number | "fill" | "hug"; h?: number | "fill" | "hug";
  gap?: number; radius?: number; minW?: number; minH?: number; maxW?: number; maxH?: number;
  borderWidth?: number; opacity?: number;
  direction?: "row" | "col"; scroll?: boolean;
  align?: "start" | "center" | "end" | "baseline";
  justify?: "start" | "center" | "end" | "space-between" | "space-around" | "space-evenly";
  pad?: number | { left: number; top: number; right: number; bottom: number };
  bg?: ClotsColor; hoverBg?: ClotsColor; pressedBg?: ClotsColor; border?: ClotsColor; color?: ClotsColor;
  font?: number | { size: number; face: number };
};
type ClotsUnknownStyleKeys<S> = S extends unknown ? Exclude<keyof S, keyof ClotsStyle> : never;
// An RX memo can widen an enum literal to string. Keep literal diagnostics on
// direct objects and check a computed string against the enum when applied.
type ClotsStyleCheck<S> = { [K in keyof S]: K extends keyof ClotsStyle
  ? string extends S[K] ? Extract<ClotsStyle[K], string> extends never ? ClotsStyle[K] : ClotsStyle[K] | string
  : ClotsStyle[K] : never };
export declare function nativeStyle<const S extends object>(s: S & ClotsStyleCheck<S> & Record<ClotsUnknownStyleKeys<S>, never>): S;
`;
const THEME = `declare module "clots" { export const theme: { ${THEME_FIELDS.map(n => `${n}: { r: number; g: number; b: number; a: number }`).join("; ")} }; }`;
const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.Preserve, jsxImportSource: "@solidjs/web", allowImportingTsExtensions: true,
  strict: true, noImplicitAny: false, noEmit: true, skipLibCheck: true, types: [],
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.esnext.d.ts"],
};
const unknown: Type = { kind: "unknown" };
const bool: Type = { kind: "boolean" };
const empty: Type = { kind: "void" };

function record(entries: Iterable<readonly [string, Type]>): Type {
  return { kind: "record", fields: Object.fromEntries(entries) };
}

export function readPlan(entry: string, read: (path: string) => string): Plan {
  if (!entry.endsWith(".rx") || entry.endsWith(".d.rx")) throw new Error(`${entry}: rx-entry-required`);
  const set = loadModules(entry, p => {
    if (!/\.rx$/.test(p)) return undefined;
    try { return read(p); }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw e;
    }
  });
  const original = set.programs.get(entry);
  if (!original) throw new Error(`${entry}: missing-rx-entry`);
  for (const [name, p] of set.programs) validate(name, p);
  const { diags } = checkModules(set);
  if (diags.length) throw new Error(diags.map(d => `${d.file ?? entry}:${d.line}: ${d.code}: ${d.msg}`).join("\n"));
  for (const p of set.programs.values()) for (const d of p.decls) {
    if (d.k === "import" && d.resolved && !set.programs.has(d.resolved)) {
      throw new Error(`${entry}:${d.line}: missing-rx-module-body: ${d.from}`);
    }
  }
  // Virtual paths preserve the relative RX module layout without exposing host
  // implementations to the loader. Their common virtual root is next to the
  // frontend's node_modules so TypeScript can resolve its own JSX libraries.
  const virtualRoot = join(root, "__clots_projection");
  const pathOf = (p: string) => join(virtualRoot, resolve("/", p).slice(1));
  const isPrelude = (f: string) => f.startsWith(virtualRoot + "/") && f.endsWith("/__prelude.ts");
  const supplement = join(virtualRoot, "__clots_prelude.d.ts");
  type Edit = { start: number; end: number; text: string };
  const modules = new Map<string, { p: Projected; first?: ProjectionMap; edits: Edit[] }>();
  for (const p of projectModules(set)) {
    const path = pathOf(p.path);
    const ast = set.programs.get(p.rx);
    const first = ast ? new ProjectionMap(ts.createSourceFile(path, p.code, ts.ScriptTarget.ES2022, true), ast) : undefined;
    const edits: Edit[] = [];
    for (const action of first?.actions ?? []) {
      if (action.body && hasOwnAwait(action.body)) continue;
      // The direct result is the operative type of a non-suspending RX action.
      const token = action.modifiers?.find(m => m.kind === ts.SyntaxKind.AsyncKeyword);
      if (token) edits.push({ start: token.getStart(), end: token.end, text: "" });
    }
    for (const [m, site] of first?.sites ?? []) if (/^[a-z]/.test(m.tag)) m.attrs.forEach((a, i) => {
      if (a.name !== "style") return;
      const attr = first!.attribute(site, i);
      const init = attr.initializer;
      if (!init || !ts.isJsxExpression(init)) throw new Error(`${p.rx}:${m.line ?? 1}: native style must be an object`);
      const e = init.expression!;
      edits.push({ start: attr.name.getStart(), end: attr.name.end, text: "data-clots-style" });
      edits.push({ start: e.getStart(), end: e.getStart(), text: "__.nativeStyle(" });
      edits.push({ start: e.end, end: e.end, text: ")" });
    });
    modules.set(path, { p, first, edits });
  }
  const annotations = new Map<Decl, string>();
  const seen = new Set<string>();
  const host = ts.createCompilerHost(options);
  const originalGetSource = host.getSourceFile.bind(host);
  const cache = new Map<string, ts.SourceFile>();
  const projected = new Map<string, string>([[supplement, indexOf + " " + THEME]]);
  host.getSourceFile = (f, version, onError) => {
    if (projected.has(f)) return ts.createSourceFile(f, projected.get(f)!, version, true);
    if (isPrelude(f)) return ts.createSourceFile(f, PRELUDE + NATIVE_STYLE, version, true);
    if (cache.has(f)) return cache.get(f);
    const sf = originalGetSource(f, version, onError);
    if (sf) cache.set(f, sf);
    return sf;
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = f => projected.has(f) || isPrelude(f) || fileExists(f);
  const directoryExists = host.directoryExists!.bind(host);
  host.directoryExists = d => [...projected.keys()].some(f => f.startsWith(d + "/")) || directoryExists(d);
  host.resolveModuleNameLiterals = (literals, from, redirect, opts) => literals.map(literal => {
    const rx = modules.get(from)?.p.rx;
    const imports = rx ? set.programs.get(rx)?.decls : undefined;
    const d = imports?.find(x => x.k === "import" && x.from === literal.text);
    if (d?.k === "import") {
      const f = d.resolved ? pathOf(`${d.resolved}.tsx`) : d.declared ? pathOf(d.declared.replace(/\.d\.rx$/, ".d.ts")) : undefined;
      if (f) return { resolvedModule: { resolvedFileName: f, extension: d.resolved ? ts.Extension.Tsx : ts.Extension.Dts } };
    }
    return ts.resolveModuleName(literal.text, from, opts, host, undefined, redirect);
  });
  // Keep projection line numbers stable: annotations stay on the same line.
  for (let i = 0; ; i++) {
    for (const [path, { p, first, edits }] of modules) {
      const patches = edits.slice();
      for (const [d, n] of first?.components ?? []) {
        const annotation = annotations.get(d);
        const type = n.parameters[0].type;
        if (annotation && type) patches.push({ start: type.getStart(), end: type.end, text: annotation });
      }
      projected.set(path, patches.sort((a, b) => b.start - a.start).reduce(
        (s, p) => s.slice(0, p.start) + p.text + s.slice(p.end), p.code,
      ));
    }
    const program = ts.createProgram([...projected.keys()], options, host);
    const checker = program.getTypeChecker();
    const maps = new Map<string, ProjectionMap>();
    for (const [path, { p, first }] of modules) if (first) {
      maps.set(p.rx, new ProjectionMap(program.getSourceFile(path)!, set.programs.get(p.rx)!));
    }
    const components = new Map<ts.Symbol | undefined, Decl>();
    const owners = new Map<ts.Node, Decl>();
    for (const map of maps.values()) for (const [d, f] of map.components) {
      components.set(checker.getSymbolAtLocation(f.name!), d);
      owners.set(f, d);
    }
    const sites = new Map<Decl, ts.JsxOpeningLikeElement[]>();
    const calls = new Map<Decl, Set<Decl>>();
    for (const map of maps.values()) for (const site of map.sites.values()) {
      const d = components.get(resolvedSymbol(checker, site.tagName));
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
    for (const map of maps.values()) for (const [d, f] of map.components) {
      if (d.propsType) continue;
      const uses = sites.get(d);
      if (!uses?.length) continue;
      const fields = new Map<string, { types: Set<string>; count: number }>();
      for (const site of uses) {
        for (const [name, init] of supplied(site)) {
          const t = init ? checker.getTypeAtLocation(init) : undefined;
          if (t && isDOM(t)) throw new Error(`${entry}: dom-handle: ${name}`);
          const text = init ? typeText(checker, t!, f) : name === "children" ? "View" : "true";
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
      if (seen.has(key) || i > components.size * 2 + 4) throw new Error(`${entry}: unresolved-component-props`);
      seen.add(key);
      continue;
    }

    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length) throw new Error(diagnostics.map(d => {
      const project = d.file && modules.get(d.file.fileName)?.p;
      const line = project && d.file && d.start !== undefined ? project.lines[d.file.getLineAndCharacterOfPosition(d.start).line] : undefined;
      return `${project?.rx ?? entry}${line ? `:${line}` : ""}: TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
    }).join("\n"));
    const types = new Map<object, Type>();
    const order = new Map<object, number>();
    const hosts = new Map<Decl, Map<string, Type>>();
    for (const [name, map] of maps) {
      for (const [key, n] of map.values) order.set(key, n.pos);
      const sf = program.getSourceFile(pathOf(`${name}.tsx`))!;
      collectTypes(name, map, checker, components, types,
        set.programs.get(name)!.decls.filter(d => d.k === "import" && !d.resolved && d.from !== "clots"), sf, hosts);
    }
    return { entry, modules: set.programs, types, order, hosts };
  }
}

function hasOwnAwait(n: ts.Node): boolean {
  if (ts.isAwaitExpression(n)) return true;
  if (ts.isFunctionLike(n)) return false;
  return n.forEachChild(c => hasOwnAwait(c) || undefined) ?? false;
}

function resolvedSymbol(c: ts.TypeChecker, n: ts.Node): ts.Symbol | undefined {
  const s = c.getSymbolAtLocation(n);
  return s && s.flags & ts.SymbolFlags.Alias ? c.getAliasedSymbol(s) : s;
}

function supplied(site: ts.JsxOpeningLikeElement): Map<string, ts.Expression | undefined> {
  const out = new Map<string, ts.Expression | undefined>();
  for (const p of site.attributes.properties) if (ts.isJsxAttribute(p)) {
    const init = p.initializer;
    out.set(p.name.getText(), init && ts.isJsxExpression(init) ? init.expression : undefined);
  }
  if (ts.isJsxOpeningElement(site) && ts.isJsxElement(site.parent) && site.parent.children.some(n => !ts.isJsxText(n))) {
    out.set("children", undefined);
  }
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
    return f.endsWith("/__prelude.ts") && t.aliasSymbol?.name === "View" ||
      /[/\\]@solidjs[/\\]web[/\\].*[/\\]jsx\.d\.ts$/.test(f) && t.aliasSymbol?.name === "Element";
  });
}

function isDOM(t: ts.Type): boolean {
  if (isView(t)) return false;
  if (t.isUnionOrIntersection()) return t.types.some(isDOM);
  return !!t.getSymbol()?.declarations?.some(d => /[/\\]lib\.dom(?:\.iterable)?\.d\.ts$/.test(d.getSourceFile().fileName));
}

function collectTypes(entry: string, map: ProjectionMap, c: ts.TypeChecker, comps: Map<ts.Symbol | undefined, Decl>,
  types: Map<object, Type>, imports: Decl[], source: ts.SourceFile, hosts: Map<Decl, Map<string, Type>>) {
  const active = new Set<ts.Type>();
  const cache = new Map<ts.Type, Type>();
  const at = (n: ts.Node) => c.getTypeAtLocation(n);

  function signature(s: ts.Signature, n: ts.Node): Type {
    const result = s.getReturnType();
    return {
      kind: "fn",
      params: s.parameters.map(p => convert(c.getTypeOfSymbolAtLocation(p, n), n)),
      result: convert(c.getAwaitedType(result) ?? result, n),
    };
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
    const awaited = c.getAwaitedType(t);
    if (awaited && awaited !== t) return convert(awaited, n);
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
      if (ts.isSpreadElement(x)) type = convert(at(x.expression), x.expression);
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
      if (isDOM(t)) {
        if (!isCopiedEvent(x)) throw new Error(`${entry}: dom-handle: ${n.getText()}`);
        type = unknown;
      }
    }
    if (ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) {
      const symbol = c.getSymbolAtLocation(n.name);
      if (symbol) type = convert(c.getDeclaredTypeOfSymbol(symbol), n);
    }
    const d = key as Decl;
    if (d.k === "source" && type.kind === "unknown") throw new Error(`${entry}:${d.line}: unknown-type: ${d.name}`);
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
  for (const [e, site] of map.sites) if (comps.has(resolvedSymbol(c, site.tagName))) {
    types.set(e, record([...supplied(site)].map(([name, init]) =>
      [name, init ? convert(at(unwrap(init)), init) : name === "children" ? unknown : bool])));
  }

  for (const d of imports) {
    if (d.k !== "import") continue;
    const clauses = source.statements.flatMap(s => ts.isImportDeclaration(s) &&
      ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === d.from && s.importClause ? [s.importClause] : []);
    const entries = new Map<string, Type>();
    for (const { name, alias } of d.names) {
      const n = clauses.flatMap(clause => {
        if (name === "default") return clause.name?.text === alias ? [clause.name] : [];
        const named = clause.namedBindings;
        return named && ts.isNamedImports(named) ? named.elements.filter(e => e.name.text === alias).map(e => e.name) : [];
      })[0];
      if (!n) throw new Error(`${entry}:${d.line}: missing-host-signature: ${alias}`);
      const symbol = resolvedSymbol(c, n);
      if (symbol && !(symbol.flags & ts.SymbolFlags.Value)) continue;
      const s = at(n).getCallSignatures();
      if (s.length !== 1) throw new Error(`${entry}:${d.line}: invalid-host-signature: ${alias}`);
      const sig = signature(s[0], n);
      if (sig.kind !== "fn" || !sig.params.every(isData) || !isData(sig.result)) {
        throw new Error(`${entry}:${d.line}: invalid-host-wire-type: ${alias}`);
      }
      entries.set(alias, sig);
    }
    hosts.set(d, entries);
  }
}

function isData(t: Type): boolean {
  switch (t.kind) {
    case "number": case "string": case "boolean": case "void": return true;
    case "optional": case "array": return isData(t.item);
    case "record": return Object.values(t.fields).every(isData);
    default: return false;
  }
}

// These reads are observations copied into a native event at dispatch, not
// permission to pass a DOM Event or Element through a value binding.
function isCopiedEvent(n: ts.Expression): boolean {
  let p = n.parent;
  while (ts.isParenthesizedExpression(p)) p = p.parent;
  if (ts.isPropertyAccessExpression(n) && n.name.text === "preventDefault") {
    return ts.isCallExpression(p) && unwrap(p.expression) === n;
  }
  if (!ts.isPropertyAccessExpression(p)) return false;
  if (p.name.text === "preventDefault") return ts.isCallExpression(p.parent) && p.parent.expression === p;
  if (ts.isPropertyAccessExpression(n) && n.name.text === "currentTarget") {
    return p.name.text === "value" || p.name.text === "checked";
  }
  if (p.name.text !== "currentTarget" || !ts.isPropertyAccessExpression(p.parent)) return false;
  return p.parent.name.text === "value" || p.parent.name.text === "checked";
}

function combine(ts: Type[]): Type {
  if (!ts.length) return unknown;
  const first = ts[0];
  if (ts.some(t => t.kind === "optional")) {
    return { kind: "optional", item: combine(ts.map(t => t.kind === "optional" ? t.item : t)) };
  }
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
      case "un": case "peek": case "spread": case "latest": case "pending": case "throw": expr(e.e); break;
      case "await":
        if (e.stream) refuse("await-stream");
        expr(e.e); if (e.init) expr(e.init); break;
      case "catch": expr(e.e); expr(e.alt); break;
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
      case "let": case "expr": case "throw": expr(s.e); break;
      case "return": if (s.e) expr(s.e); break;
      case "action": stmts(s.body); break;
      case "sif": expr(s.c); stmts(s.t); stmts(s.f); break;
      case "refresh": case "affects": break;
      case "try": stmts(s.body); if (s.handler) stmts(s.handler); if (s.fin) stmts(s.fin); break;
      case "write": case "optimistic":
        if (s.target.ctx) refuse("context-write", s.target.name);
        s.target.path.forEach(p => { if (typeof p !== "string") expr(p); });
        expr(s.e); break;
    }
  });
  const decls = (ds: Decl[]) => ds.forEach(d => {
    line = d.line;
    switch (d.k) {
      case "typedecl": break;
      case "source": expr(d.init); break;
      case "eq": if (d.deferred) refuse("deferred-memo", d.name); expr(d.e); break;
      case "fn":
        if (d.params.some(p => p.ref)) refuse("ref-parameter", d.name);
        decls(d.decls); expr(d.tail); break;
      case "action": stmts(d.body); break;
      case "component": decls(d.decls); view(d.view); break;
      case "import":
        if (d.from !== "clots" && !d.resolved && !d.declared) refuse("missing-host-declaration", d.from);
        break;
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
          if (/^[a-z]/.test(m.tag) && a.name === "style" && a.e.k === "rec") {
            for (const f of a.e.fields) if ("key" in f && !STYLE_FIELDS.has(f.key)) refuse("unknown-style-field", f.key);
          }
          expr(a.e);
        }
        view(m.children); break;
      case "mif": expr(m.c); decls(m.tDecls); view(m.t); decls(m.fDecls); view(m.f); break;
      case "mfor": expr(m.xs); decls(m.decls); view(m.body); break;
      case "loading": if (m.on) expr(m.on); view(m.fallback); decls(m.decls); view(m.body); break;
      case "errored": view(m.fallback); decls(m.decls); view(m.body); break;
      default: refuse(m.k);
    }
  });
  decls(p.decls); view(p.view);
}
