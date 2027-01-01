import { elements, nativeJSX } from "./elements.ts";
import { checkOperations, needsUnknownRecordIndex, projectOperationPrelude } from "./operations.ts";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { checkModules } from "#rx/src/check.ts";
import { loadModules } from "#rx/src/modules.ts";
import { PRELUDE, projectModules, type Projected } from "#rx/types/project.ts";
import type { Decl, Expr, Markup, Program, Stmt } from "#rx/src/ast.ts";
import type { HostSignature, Plan, Type } from "./schema.ts";
import { ProjectionMap, unwrap } from "./projection-map.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const operationPrelude = projectOperationPrelude(PRELUDE.replace('import type { JSX } from "@solidjs/web/jsx-runtime";', ""));
const THEME_FIELDS = ["bg", "surface", "border", "text", "muted", "subtle", "accent"];
const STYLE_FIELDS = new Set([
  "direction", "scroll", "w", "h", "gap", "radius", "minW", "minH", "maxW", "maxH", "borderWidth", "opacity",
  "align", "justify", "pad", "bg", "hoverBg", "pressedBg", "border", "color", "font",
]);
const STYLE_WORDS = {
  w: ["fill", "hug"], h: ["fill", "hug"], direction: ["row", "col"],
  align: ["start", "center", "end", "baseline"],
  justify: ["start", "center", "end", "space-between", "space-around", "space-evenly"],
  "font.face": ["regular", "bold"],
};
const styleWords = (field: keyof typeof STYLE_WORDS) => STYLE_WORDS[field].map(w => JSON.stringify(w));
const styleUnion = (field: keyof typeof STYLE_WORDS) => styleWords(field).join(" | ");
const NATIVE_STYLE = `
type ClotsColor = { r: number; g: number; b: number; a: number };
type ClotsStyle = {
  w?: number | ${styleUnion("w")}; h?: number | ${styleUnion("h")};
  gap?: number; radius?: number; minW?: number; minH?: number; maxW?: number; maxH?: number;
  borderWidth?: number; opacity?: number;
  direction?: ${styleUnion("direction")}; scroll?: boolean;
  align?: ${styleUnion("align")};
  justify?: ${styleUnion("justify")};
  pad?: number | { left: number; top: number; right: number; bottom: number };
  bg?: ClotsColor; hoverBg?: ClotsColor; pressedBg?: ClotsColor; border?: ClotsColor; color?: ClotsColor;
  font?: number | { size: number; face?: ${styleUnion("font.face")} };
};
type ClotsUnknownStyleKeys<S> = S extends object ? Exclude<keyof S, keyof ClotsStyle> : never;
export declare function nativeStyle<const S extends ClotsStyle | undefined>(s: S & (Record<ClotsUnknownStyleKeys<S>, never> | undefined)): S;
export declare function nativeImageStyle<const S extends { w: number; h: number }>(s: S & Record<Exclude<keyof S, "w" | "h">, never>): S;
export declare function styleMemo<const T>(v: T, ok: Async<T> extends true ? "MISSING_AWAIT" : true): T;
`;
const THEME = `declare module "clots" { export const theme: { ${THEME_FIELDS.map(n => `${n}: { r: number; g: number; b: number; a: number }`).join("; ")} }; }`;
// Keep TS's check of the authored target path, but don't infer a setter
// from that flow-narrowed read. The type query runs beside the declaration;
// each computed path key is checked using its type at the site.
const NATIVE_ACCESS = `
type SlotKey<T, K> = K extends keyof T ? K : K extends \`\${infer I extends number}\` ? I & keyof T : never;
type SlotKeys<T, K> = T extends unknown ? SlotKey<T, K> : never;
type ValidKeys<T, K> = K extends unknown ? [SlotKeys<T, K>] extends [never] ? never : K : never;
type SlotCases<T, K, Rest extends readonly PropertyKey[]> = T extends unknown
  ? SlotKey<T, K> extends infer I
    ? I extends keyof T ? (v: WriteSlot<T[I], Rest>) => void : never
    : never
  : never;
type WriteSlot<T, P extends readonly PropertyKey[]> =
  P extends readonly [infer K extends PropertyKey, ...infer Rest extends PropertyKey[]]
    ? [K] extends [ValidKeys<NonNullable<T>, K>]
      ? [SlotCases<NonNullable<T>, K, Rest>] extends [never] ? never
        : SlotCases<NonNullable<T>, K, Rest> extends (v: infer V) => void ? V : never
      : never
    : T;
type SlotSetter<T> = ((v: T | ((previous: T) => T)) => void) & { readonly __rxSlot: T };
export declare function writeSlot<T>(): <const P extends readonly PropertyKey[]>(target: unknown, ...path: P) =>
  SlotSetter<WriteSlot<T, P>>;
// An unproven record lookup is data, but its concrete type is not known.
// This is only in the checked projection, never in generated Blood.
export declare function unknownIndex(value: unknown): unknown;
`;
const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.Preserve, allowImportingTsExtensions: true,
  strict: true, noImplicitAny: false, noUncheckedIndexedAccess: true, noEmit: true, skipLibCheck: true, types: [],
  lib: ["lib.es2022.d.ts", "lib.esnext.d.ts"],
};
const unknown: Type = { kind: "unknown" };
const bool: Type = { kind: "boolean" };
const empty: Type = { kind: "void" };
type Edit = { start: number; end: number; text: string };

function record(entries: Iterable<readonly [string, Type]>): Type {
  return { kind: "record", fields: Object.fromEntries(entries) };
}

function styleSites(map: ProjectionMap) {
  return [...map.sites.keys()].filter(m => /^[a-z]/.test(m.tag))
    .flatMap(m => m.attrs.filter(a => a.name === "style").map(a => a.e));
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
  const modules = new Map<string, { p: Projected; first?: ProjectionMap; edits: Edit[] }>();
  for (const p of projectModules(set)) {
    const path = pathOf(p.path);
    const ast = set.programs.get(p.rx);
    const sf = ts.createSourceFile(path, p.code, ts.ScriptTarget.ES2022, true);
    const first = ast ? new ProjectionMap(sf, ast, p.rx, p.lines) : undefined;
    const edits: Edit[] = [];
    let slotPrefix = "__clots_slot_";
    while (p.code.includes(slotPrefix)) slotPrefix += "_";
    for (const [key, name] of first?.values ?? []) {
      if ((key as Decl).k !== "source" || !ts.isIdentifier(name)) continue;
      // TS narrows `typeof x` at the write site too. Query its type before
      // entering any later guard, using an alias in the same lexical scope.
      const end = name.parent.parent.parent.end;
      edits.push({ start: end, end, text: ` type ${slotPrefix}${name.text} = typeof ${name.text};` });
    }
    for (const [target, { setter, indices }] of first?.writes ?? []) {
      let i = 0;
      const keys = target.path.map(k => typeof k === "string" ? JSON.stringify(k) : indices[i++].getText(sf));
      edits.push({ start: setter.expression.getStart(sf), end: setter.expression.end,
        text: `__.writeSlot<${slotPrefix}${target.name}>()` });
      if (keys.length) {
        const end = setter.arguments[0].end;
        edits.push({ start: end, end, text: ", " + keys.join(", ") });
      }
    }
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
      edits.push({ start: e.getStart(), end: e.getStart(), text: m.tag === "image" ? "__.nativeImageStyle(" : "__.nativeStyle(" });
      edits.push({ start: e.end, end: e.end, text: ")" });
    });
    modules.set(path, { p, first, edits });
  }
  const annotations = new Map<Decl, string>();
  const styleMemos = new Set<Decl>();
  const unknownIndices = new Set<Expr>();
  const seen = new Set<string>();
  const host = ts.createCompilerHost(options);
  const originalGetSource = host.getSourceFile.bind(host);
  const cache = new Map<string, ts.SourceFile>();
  const projected = new Map<string, string>([[supplement, operationPrelude.ambient + THEME + nativeJSX]]);
  const projectedLines = new Map<string, number[]>();
  host.getSourceFile = (f, version, onError) => {
    if (projected.has(f)) return ts.createSourceFile(f, projected.get(f)!, version, true);
    if (isPrelude(f)) return ts.createSourceFile(f, operationPrelude.prelude + NATIVE_STYLE + NATIVE_ACCESS, version, true);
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
  for (let i = 0; ; i++) {
    for (const [path, { p, first, edits }] of modules) {
      const patches = edits.slice();
      for (const [e, n] of first?.expressions ?? []) if (unknownIndices.has(e)) {
        const f = n.getSourceFile();
        patches.push({ start: n.getStart(f), end: n.getStart(f), text: "__.unknownIndex(" });
        patches.push({ start: n.end, end: n.end, text: ")" });
      }
      for (const [key, name] of first?.values ?? []) if (styleMemos.has(key as Decl) && ts.isIdentifier(name)) {
        const init = (name.parent as ts.VariableDeclaration).initializer as ts.CallExpression;
        patches.push({ start: init.expression.getStart(), end: init.expression.end, text: "__.styleMemo" });
      }
      for (const [d, n] of first?.components ?? []) {
        const annotation = annotations.get(d);
        const type = n.parameters[0].type;
        if (annotation && type) patches.push({ start: type.getStart(), end: type.end, text: annotation });
      }
      const edited = applyEdits(p, patches);
      projected.set(path, edited.code);
      projectedLines.set(path, edited.lines);
    }
    const program = ts.createProgram([...projected.keys()], options, host);
    const checker = program.getTypeChecker();
    const maps = new Map<string, ProjectionMap>();
    for (const [path, { p, first }] of modules) if (first) {
      maps.set(p.rx, new ProjectionMap(program.getSourceFile(path)!, set.programs.get(p.rx)!, p.rx, projectedLines.get(path)!));
    }
    // Contextually preserve literals in unannotated, immutable style memos
    // (including conditional records, aliases, and spreads). Don't change
    // sources or array inference, or override an authored type annotation.
    const memos = new Map<ts.Symbol, { d: Extract<Decl, { k: "eq" }>; map: ProjectionMap }>();
    for (const map of maps.values()) for (const [key, name] of map.values) {
      const d = key as Decl;
      if (d.k !== "eq" || d.type) continue;
      const s = resolvedSymbol(checker, name);
      if (s) memos.set(s, { d, map });
    }
    const checked = new Set<Expr>();
    function preserveStyle(e: Expr, map: ProjectionMap) {
      if (checked.has(e)) return;
      checked.add(e);
      if (e.k === "if") {
        preserveStyle(e.t, map);
        preserveStyle(e.f, map);
      } else if (e.k === "bin" && (e.op === "??" || e.op === "||" || e.op === "&&")) {
        preserveStyle(e.l, map);
        preserveStyle(e.r, map);
      } else if (e.k === "rec") {
        for (const f of e.fields) if ("spread" in f) preserveStyle(f.spread, map);
        else if (f.key === "font") preserveStyle(f.v, map);
      } else if (e.k === "id") {
        const s = resolvedSymbol(checker, map.expressions.get(e)!);
        const memo = s && memos.get(s);
        if (!memo) return;
        // Only a record-producing memo needs contextual literal inference.
        if (memo.d.e.k === "rec" || memo.d.e.k === "if" || memo.d.e.k === "bin") styleMemos.add(memo.d);
        preserveStyle(memo.d.e, memo.map);
      }
    }
    const preserved = styleMemos.size;
    for (const map of maps.values()) for (const e of styleSites(map)) preserveStyle(e, map);
    const components = new Map<ts.Symbol | undefined, { decl: Decl; fn: ts.FunctionDeclaration }>();
    const owners = new Map<ts.Node, Decl>();
    for (const map of maps.values()) for (const [d, f] of map.components) {
      components.set(checker.getSymbolAtLocation(f.name!), { decl: d, fn: f });
      owners.set(f, d);
    }
    const sites = new Map<Decl, ts.JsxOpeningLikeElement[]>();
    const calls = new Map<Decl, Set<Decl>>();
    for (const map of maps.values()) for (const site of map.sites.values()) {
      const d = components.get(resolvedSymbol(checker, site.tagName))?.decl;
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
    if (styleMemos.size !== preserved) continue;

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

    // Inferred props must settle first: a known record and literal key must
    // retain their precise checked type. Widen only implicit-any record reads
    // in the projection, then check actual consumers again. This set grows
    // at most once per authored index expression.
    const widened = unknownIndices.size;
    for (const map of maps.values()) for (const [e, n] of map.expressions) {
      if (e.k === "index" && needsUnknownRecordIndex(checker, n)) unknownIndices.add(e);
    }
    if (unknownIndices.size !== widened) {
      seen.clear();
      i = -1; // fresh bounded inference pass on the new projected type surface
      continue;
    }

    // Reject unknown native operations before expanding their callable
    // types: overloaded TS library types can contain recursive signatures.
    const unsupported: string[] = [];
    for (const [name, map] of maps) {
      const location = (n: ts.Node) => {
        const f = n.getSourceFile();
        const line = projectedLines.get(f.fileName)?.[f.getLineAndCharacterOfPosition(n.getStart(f)).line];
        return `${name}${line ? `:${line}` : ""}`;
      };
      checkOperations(checker, map.expressions, (n, op, reason) => {
        const feature = `operation ${op}`;
        unsupported.push(`${location(n)}: unsupported ${feature}${reason ? `: ${reason}` : ""}`);
      });
      for (const apply of map.effects.values()) if (hasOwnAwait(apply.body)) {
        unsupported.push(`${location(apply)}: unsupported await in effect`);
      }
      // Check explicit stream syntax against the actual imported declaration
      // before generic TS diagnostics can disguise plain-await-of-stream as
      // a different missing-await message. A lexical shadow is not an import.
      const imports = set.programs.get(name)!.decls.filter(d => d.k === "import" && d.declared && !d.resolved);
      for (const [e, n] of map.expressions) {
        if (e.k !== "await") continue;
        const authored = e.e.k === "call" && e.e.f.k === "id" ? map.expressions.get(e.e.f) : undefined;
        const symbol = authored && checker.getSymbolAtLocation(authored);
        const direct = authored && ts.isIdentifier(authored) && symbol && !!(symbol.flags & ts.SymbolFlags.Alias) &&
          imports.some(d => d.k === "import" && d.names.some(x => x.alias === authored.text));
        const sigs = direct ? checker.getTypeAtLocation(authored!).getCallSignatures() : [];
        const mode = sigs.length === 1 ? hostReturn(checker, sigs[0].getReturnType()).mode : undefined;
        if (e.stream && mode !== "stream") unsupported.push(`${location(n)}: unsupported await-stream: requires a direct imported AsyncIterable`);
        if (!e.stream && mode === "stream") unsupported.push(`${location(n)}: unsupported plain await of AsyncIterable; use standing await*`);
      }
      for (const e of styleSites(map)) {
        const n = map.expressions.get(e)!;
        for (const message of invalidStyle(checker, n)) {
          unsupported.push(`${location(n)}: RX type mismatch in view attribute style: ${message}`);
        }
      }
    }
    if (unsupported.length) throw new Error([...new Set(unsupported)].join("\n"));
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length) throw new Error(diagnostics.map(d => {
      const project = d.file && modules.get(d.file.fileName)?.p;
      if (!project || !d.file || d.start === undefined) return `${entry}: cannot type-check RX types`;
      const at = d.start;
      const line = projectedLines.get(d.file.fileName)?.[d.file.getLineAndCharacterOfPosition(at).line];
      const feature = [...(maps.get(project.rx)?.locations ?? [])]
        .filter(([n]) => n.getStart() <= at && n.end >= at)
        .sort(([a], [b]) => a.getWidth() - b.getWidth())[0]?.[1] ?? "type declaration";
      const message = ts.flattenDiagnosticMessageText(d.messageText, " ")
        .replace(/import\(["'][^"']+["']\)\./g, "")
        .replaceAll(virtualRoot, "")
        .replace(/\.rx\.tsx\b/g, ".rx")
        .replace(/(['"])[^'"]*(?:__prelude\.ts|[/\\]node_modules[/\\])[^'"]*\1/g, "RX type library")
        .replace(/\b__clots_slot_+([\w$]+)\b/g, "$1")
        .replace(/\b(?:WriteSlot|SlotSetter|ClotsStyle|ClotsUnknownStyleKeys)\b/g, "declared type");
      return `${project.rx}${line ? `:${line}` : ""}: RX type mismatch in ${feature}: ${message}`;
    }).join("\n"));
    const types = new Map<object, Type>();
    const order = new Map<object, number>();
    const hosts = new Map<Decl, Map<string, HostSignature>>();
    for (const [name, map] of maps) {
      for (const [key, n] of map.values) order.set(key, n.pos);
      const sf = program.getSourceFile(pathOf(`${name}.tsx`))!;
      collectTypes(name, map, checker, components, types,
        set.programs.get(name)!.decls.filter(d => d.k === "import" && !d.resolved && d.from !== "clots"), sf, hosts);
    }
    return { entry, modules: set.programs, types, order, hosts };
  }
}

function invalidStyle(c: ts.TypeChecker, node: ts.Node): string[] {
  const alts = (t: ts.Type) => t.isUnion() ? t.types : [t];
  const property = (t: ts.Type, name: string) => {
    const p = c.getPropertyOfType(t, name);
    return p ? alts(c.getTypeOfSymbolAtLocation(p, node)) : [];
  };
  const styles = alts(c.getTypeAtLocation(node));
  for (const type of styles) {
    if (type.flags & ts.TypeFlags.Undefined) continue;
    if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) || c.isArrayLikeType(type) || type.getCallSignatures().length) {
      return [`native style must be an object, got ${c.typeToString(type)}`];
    }
  }
  // Inference of nativeStyle's generic constraint can fall back to the
  // all-optional ClotsStyle shape for an object with no known keys. Check the
  // original, checked argument instead of that inferred parameter type.
  // Inspect every union alternative: the union's shared properties can omit
  // keys present in only one conditional branch.
  const unknownFields = new Set<string>();
  for (const type of styles) {
    if (type.flags & ts.TypeFlags.Undefined) continue;
    for (const field of c.getPropertiesOfType(type)) {
      if (!STYLE_FIELDS.has(field.getName())) unknownFields.add(field.getName());
    }
  }
  const badWords = (Object.keys(STYLE_WORDS) as (keyof typeof STYLE_WORDS)[]).flatMap(field => {
    const values = field === "font.face" ? styles.flatMap(t => property(t, "font").flatMap(f => property(f, "face")))
      : styles.flatMap(t => property(t, field));
    const bad = values.filter(t => t.flags & ts.TypeFlags.StringLike &&
      (!t.isStringLiteral() || !STYLE_WORDS[field].some(word => word === t.value)));
    if (!bad.length) return [];
    const allowed = [...(field === "w" || field === "h" ? ["a number"] : []), ...styleWords(field)];
    const got = [...new Set(bad.map(t => t.isStringLiteral() ? JSON.stringify(t.value) : c.typeToString(t)))].join(" | ");
    return [`${field} needs ${allowed.slice(0, -1).join(", ")} or ${allowed.at(-1)}, but this is ${got === "string" ? "a string" : got}`];
  });
  return [...[...unknownFields].sort().map(field => `unknown-style-field: ${field}`), ...badWords];
}

function applyEdits(p: Projected, edits: Edit[]): Pick<Projected, "code" | "lines"> {
  let code = p.code;
  const lines = p.lines.slice();
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    const startLine = code.slice(0, e.start).split("\n").length - 1;
    const oldBreaks = code.slice(e.start, e.end).split("\n").length - 1;
    const newBreaks = e.text.split("\n").length - 1;
    if (oldBreaks || newBreaks) lines.splice(startLine + 1, oldBreaks,
      ...Array<number>(newBreaks).fill(lines[startLine]));
    code = code.slice(0, e.start) + e.text + code.slice(e.end);
  }
  return { code, lines };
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
  return !!t.getProperty("__clotsView")?.declarations?.some(d =>
    d.getSourceFile().fileName.endsWith("/__clots_prelude.d.ts"));
}

function hostReturn(c: ts.TypeChecker, returned: ts.Type): {mode: HostSignature["mode"]; wire: ts.Type; item?: ts.Type} {
  const builtin = returned.getSymbol();
  // Resolve the actual standard library symbol, not author spelling:
  // an alias of the built-in AsyncIterable is valid, a lookalike is not.
  const stream = builtin?.getName() === "AsyncIterable" &&
    builtin.declarations?.some(x => /[/\\]lib\.es\d+\.asynciterable\.d\.ts$/.test(x.getSourceFile().fileName));
  const item = stream ? c.getTypeArguments(returned as ts.TypeReference)[0] : undefined;
  const awaited = c.getAwaitedType(returned);
  return { mode: stream ? "stream" : awaited && awaited !== returned ? "promise" : "plain",
    wire: item ?? awaited ?? returned, item };
}

function collectTypes(entry: string, map: ProjectionMap, c: ts.TypeChecker,
  comps: Map<ts.Symbol | undefined, { decl: Decl; fn: ts.FunctionDeclaration }>,
  types: Map<object, Type>, imports: Decl[], source: ts.SourceFile, hosts: Map<Decl, Map<string, HostSignature>>) {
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
    if (sigs.length || !(t.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) || c.getIndexInfosOfType(t).length) return unknown;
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
        if (context && !ts.findAncestor(x, ts.isJsxExpression)) {
          const ct = convert(context, n);
          if (ct.kind === type.kind || ct.kind === "optional") type = ct;
        }
      }
      if (e.k === "fn" && e.stmts) types.set(e.body, empty); // upstream synthetic tail
    }
    if (ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) {
      const symbol = c.getSymbolAtLocation(n.name);
      if (symbol) type = convert(c.getDeclaredTypeOfSymbol(symbol), n);
    }
    const d = key as Decl;
    if (d.k === "source") {
      if (type.kind === "unknown") throw new Error(`${entry}:${d.line}: unknown-type: ${d.name}`);
    }
    types.set(key, type);
  }
  for (const [target, { setter }] of map.writes) {
    const slot = c.getPropertyOfType(at(setter), "__rxSlot");
    if (!slot) throw new Error(`${entry}: write-target-type: ${target.name}`);
    types.set(target, convert(c.getTypeOfSymbolAtLocation(slot, setter), setter));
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
  for (const [e, site] of map.sites) {
    const component = comps.get(resolvedSymbol(c, site.tagName));
    if (!component) continue;
    const fields = new Map<string, Type>([...supplied(site)].map(([name, init]) =>
      [name, init ? convert(at(unwrap(init)), init) : name === "children" ? unknown : bool]));
    if (component.decl.k === "component" && component.decl.propsType) {
      const param = component.fn.parameters[0].name;
      for (const p of c.getPropertiesOfType(at(param))) {
        if (!(p.flags & ts.SymbolFlags.Optional) || fields.has(p.getName())) continue;
        fields.set(p.getName(), convert(c.getTypeOfSymbolAtLocation(p, param), param));
      }
    }
    types.set(e, record(fields));
  }

  for (const d of imports) {
    if (d.k !== "import") continue;
    const clauses = source.statements.flatMap(s => ts.isImportDeclaration(s) &&
      ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === d.from && s.importClause ? [s.importClause] : []);
    const entries = new Map<string, HostSignature>();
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
      const {mode, wire, item} = hostReturn(c, s[0].getReturnType());
      const sig: HostSignature = {
        kind: "fn",
        params: s[0].parameters.map(p => convert(c.getTypeOfSymbolAtLocation(p, n), n)),
        result: convert(wire, n),
        mode,
      };
      if (!sig.params.every(isData) || !isData(sig.result) || (mode === "stream" && (!item || sig.result.kind === "void"))) {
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
  // The closed seed can be evaluated once at question-owner creation.
  // Reactive/dynamic defaults require a separate dependency contract; do
  // not admit them only to ignore their reads.
  const firstPaintValue = (e: Expr): boolean => {
    switch (e.k) {
      case "lit": return true;
      case "un": case "spread": return firstPaintValue(e.e);
      case "bin": return firstPaintValue(e.l) && firstPaintValue(e.r);
      case "if": return firstPaintValue(e.c) && firstPaintValue(e.t) && firstPaintValue(e.f);
      case "tpl": return e.parts.every(p => typeof p === "string" || firstPaintValue(p));
      case "arr": return e.items.every(firstPaintValue);
      case "rec": return e.fields.every(f => firstPaintValue("spread" in f ? f.spread : f.v));
      case "member": return firstPaintValue(e.o);
      case "index": return firstPaintValue(e.o) && firstPaintValue(e.i);
      default: return false;
    }
  };
  const expr = (e: Expr): void => {
    switch (e.k) {
      case "lit": case "id": break;
      case "un": case "peek": case "spread": case "latest": case "pending": case "throw": expr(e.e); break;
      case "await":
        if (e.stream) refuse("await-stream");
        expr(e.e);
        if (e.init) {
          if (!firstPaintValue(e.init)) refuse("await-first-paint", "requires a closed literal-based value expression; bindings and calls are not supported");
          expr(e.init);
        }
        break;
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
      case "pre": refuse("previous-instant read (pre)", e.name); break;
      case "use": refuse("context read (use)", e.name); break;
      case "draft": refuse("draft block"); break;
      case "stylemap": refuse("CSS style map"); break;
      case "serverfn": refuse("anonymous server function"); break;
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
  const standing = (e: Expr, allowed: boolean) => {
    if (e.k === "await" && e.stream) {
      if (!allowed || e.init || e.e.k !== "call" || e.e.f.k !== "id") refuse("await-stream", "requires a standing direct imported AsyncIterable");
      expr(e.e);
    } else expr(e);
  };
  const decls = (ds: Decl[], owner = true) => ds.forEach(d => {
    line = d.line;
    switch (d.k) {
      case "typedecl": break;
      case "source": standing(d.init, owner && !!d.question); break;
      case "eq": if (d.deferred) refuse("deferred-memo", d.name); standing(d.e, owner); break;
      case "fn":
        if (d.params.some(p => p.ref)) refuse("ref-parameter", d.name);
        decls(d.decls, false); expr(d.tail); break;
      case "action": stmts(d.body); break;
      case "component": decls(d.decls); view(d.view); break;
      case "import":
        if (d.from !== "clots" && !d.resolved && !d.declared) refuse("missing-host-declaration", d.from);
        break;
      case "effect": d.inputs.forEach(expr); stmts(d.body); break;
      case "server": refuse("server function", d.name); break;
      case "context": refuse("context", d.name); break;
      case "provide": refuse("context provision", d.name); break;
      case "error": refuse("error class", d.name); break;
    }
  });
  const view = (ms: Markup[]): void => ms.forEach(m => {
    line = m.line ?? line;
    switch (m.k) {
      case "text": if (m.s.trim()) refuse("literal text outside native <text value={...}>"); break;
      case "read": expr(m.e); break; // only component children are a view expression
      case "el": {
        if (/^[a-z]/.test(m.tag)) {
          const spec = elements.get(m.tag);
          if (!spec) { refuse("unsupported native element", m.tag); break; }
          const supplied = new Set<string>();
          for (const a of m.attrs) {
            if (!Object.hasOwn(spec.attrs, a.name)) refuse("unsupported native attribute", `${m.tag}.${a.name}`);
            if (supplied.has(a.name)) refuse("duplicate native attribute", `${m.tag}.${a.name}`);
            supplied.add(a.name);
            if (m.tag === "field" && a.name === "multiline" && (a.e.k !== "lit" || typeof a.e.v !== "boolean"))
              refuse("field.multiline must be a boolean literal");
            if (a.name === "style" && a.e.k === "rec") {
              for (const f of a.e.fields) if ("key" in f && !STYLE_FIELDS.has(f.key)) refuse("unknown-style-field", f.key);
            }
          }
          for (const name of spec.required) if (!supplied.has(name)) refuse("missing native attribute", `${m.tag}.${name}`);
          if (!spec.children && m.children.length) refuse("native leaf cannot have children", m.tag);
        }
        for (const a of m.attrs) expr(a.e);
        view(m.children); break;
      }
      case "mif": expr(m.c); decls(m.tDecls); view(m.t); decls(m.fDecls); view(m.f); break;
      case "mfor": expr(m.xs); decls(m.decls); view(m.body); break;
      case "loading": if (m.on) expr(m.on); view(m.fallback); decls(m.decls); view(m.body); break;
      case "errored": view(m.fallback); decls(m.decls); view(m.body); break;
      case "portal": refuse("portal"); break;
      case "style": refuse("CSS style element"); break;
    }
  });
  decls(p.decls); view(p.view);
}
