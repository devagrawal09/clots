import ts from "typescript";
import type { Expr } from "#rx/src/ast.ts";
import { projectedIndex } from "./projection-map.ts";
type Form = "method" | "property" | "index" | "prelude" | "global" | "binary" | "unary" | "syntax";
type Domain = "string" | "list" | "number" | "boolean" | "record" | "value" | "optional";
type NativeOperation = {
  readonly id: string;
  readonly form: Form;
  readonly receiver: Domain;
  readonly name: string;
  /** An entry without a refusal is part of the native surface. */
  readonly refusal?: string;
  readonly projection?: string;
};
const row = (id: string, form: Form, receiver: Domain, name: string, refusal?: string, projection?: string):
NativeOperation => ({ id, form, receiver, name, refusal, projection });
const method = (receiver: Domain, name: string, refusal?: string) =>
  row(`${receiver}.${name}`, "method", receiver, name, refusal);
const prelude = (name: string, refusal?: string, projection?: string) =>
  row(`prelude.${name}`, "prelude", "value", name, refusal, projection);
const binary = (family: Domain, name: string) => row(`${family}.${name}`, "binary", family, name);
const global = (name: string) => row(`number.${name}`, "global", "number", name, "not in the pinned RX prelude");
const notLowered = "not lowered to native values";
const callback = `(item: X[number], index: number, list: X)`;

/** One inventory, including deliberate refusals. Keyed by operation and the
 * checked receiver, so `x.indexOf`, `xs.indexOf` and RX `indexOf(xs, f)` never
 * share their semantics. Lexical RX functions/actions/props/hosts aren't
 * library operations. */
export const operations: readonly NativeOperation[] = [
  ...["trim", "trimStart", "trimEnd", "toLowerCase", "toUpperCase", "includes", "slice", "charAt", "at",
    "startsWith", "endsWith", "substring", "indexOf", "lastIndexOf", "concat"].map(n => method("string", n)),
  ...["split", "replace", "replaceAll", "padStart", "padEnd", "repeat", "localeCompare"].map(n => method("string", n, notLowered)),
  ...["find", "findIndex", "findLast", "filter", "map", "some", "every", "slice", "toSorted", "toReversed",
    "includes", "indexOf", "lastIndexOf", "at", "join"].map(n => method("list", n)),
  ...["flatMap", "reduce", "concat", "with"].map(n => method("list", n, notLowered)),
  ...["toFixed", "toString"].map(n => method("number", n, notLowered)),
  ...["Number", "parseInt", "parseFloat", "Math.min", "Math.max", "Math.round", "Math.floor", "Math.ceil",
    "Math.abs", "Math.trunc", "isNaN", "isFinite"].map(global),
  ...(["string", "list"] as const).flatMap(receiver => [
    row(`${receiver}.length`, "property", receiver, "length"),
    row(`${receiver}.index`, "index", receiver, "[]"),
  ]),
  prelude("str"),
  prelude("len"),
  prelude("map", undefined, `export declare function map<X extends readonly unknown[], U>(xs: X, f: ${callback} => U): U[];`),
  prelude("filter", undefined, `export declare function filter<X extends readonly unknown[]>(xs: X, f: ${callback} => unknown): X[number][];`),
  // Pinned projectModules doesn't import this RX builtin at all.
  prelude("indexOf", undefined, `declare function indexOf<X extends readonly unknown[]>(xs: X, f: ${callback} => unknown): number;`),
  prelude("every", notLowered),
  prelude("sum", notLowered),
  prelude("fail", notLowered),
  prelude("fetch", "declare an ordinary typed host import instead"),
  prelude("log", notLowered),
  prelude("until", notLowered),
  prelude("onSettled", notLowered),
  prelude("onFlush", notLowered),
  ...["-", "*", "/", "%"].map(n => binary("number", n)),
  binary("value", "+"),
  ...["==", "!=", "<", "<=", ">", ">=", "&&", "||"].map(n => binary("value", n)),
  binary("optional", "??"),
  row("number.negate", "unary", "number", "-"),
  row("value.not", "unary", "value", "!"),
  row("value.conditional", "syntax", "value", "?:"),
  row("value.template", "syntax", "value", "template"),
  row("optional.member", "syntax", "optional", "?.field"),
  row("optional.index", "syntax", "optional", "?.[]"),
  row("optional.method", "syntax", "optional", "?.method()"),
  row("record.field", "property", "record", ".field"),
  row("record.index", "index", "record", "[]"),
  row("list.literal", "syntax", "list", "[]"),
  row("list.spread", "syntax", "list", "..."),
  row("record.literal", "syntax", "record", "{}"),
  row("record.spread", "syntax", "record", "..."),
];

export function lookupOperation(form: Form, receiver: Domain, name: string): NativeOperation | undefined {
  return operations.find(op => op.form === form && op.receiver === receiver && op.name === name);
}

export function projectOperationPrelude(prelude: string) {
  let ambient = "";
  for (const op of operations) if (op.projection) {
    const original = new RegExp(`^export declare function ${op.name}<.*$`, "m");
    if (original.test(prelude)) prelude = prelude.replace(original, op.projection);
    else ambient += op.projection + "\n";
  }
  return { prelude, ambient };
}

function domain(c: ts.TypeChecker, t: ts.Type): Domain {
  const present = c.getNonNullableType(t);
  if (present.isUnion()) {
    const kinds = new Set(present.types.map(item => domain(c, item)));
    return kinds.size === 1 ? kinds.values().next().value! : "value";
  }
  if (present.flags & ts.TypeFlags.StringLike) return "string";
  if (present.flags & ts.TypeFlags.NumberLike) return "number";
  if (present.flags & ts.TypeFlags.BooleanLike) return "boolean";
  if (c.isArrayType(present) || c.isTupleType(present)) return "list";
  if (present.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) return "record";
  return "value";
}

export function needsUnknownRecordIndex(c: ts.TypeChecker, n: ts.Expression): boolean {
  // Only an authored index on a checked record can become an untyped lookup.
  // A synthetic widening already has a genuine unknown result.
  return ts.isElementAccessExpression(n) && domain(c, c.getTypeAtLocation(n.expression)) === "record" &&
    !!(c.getTypeAtLocation(n).flags & ts.TypeFlags.Any);
}

const lib = (d: ts.Declaration) => /[/\\]lib\.es[^/\\]*\.d\.ts$/.test(d.getSourceFile().fileName);
const rxPrelude = (d: ts.Declaration) => /[/\\](?:__prelude\.ts|__clots_prelude\.d\.ts)$/.test(d.getSourceFile().fileName);
function declarations(c: ts.TypeChecker, n: ts.Node | undefined): readonly ts.Declaration[] {
  const s = n && c.getSymbolAtLocation(n);
  return (s && (s.flags & ts.SymbolFlags.Alias ? c.getAliasedSymbol(s) : s)?.declarations) ?? [];
}

export function checkOperations(c: ts.TypeChecker, nodes: Map<Expr, ts.Expression>,
  refuse: (at: ts.Node, name: string, reason?: string) => void) {
  const at = (n: ts.Node) => c.getTypeAtLocation(n);
  const callee = new Set<Expr>();
  for (const e of nodes.keys()) if (e.k === "call") callee.add(e.f);
  function allowed(n: ts.Node, form: Form, receiver: Domain, name: string) {
    const op = lookupOperation(form, receiver, name);
    if (!op || op.refusal) {
      refuse(n, op?.id ?? `${receiver}.${name}`, op?.refusal);
    }
  }
  function reference(n: ts.Node, form: Form, receiver: Domain, name: string, e: Expr) {
    allowed(n, form, receiver, name);
    if (!callee.has(e)) refuse(n, `${receiver}.${name}`, "library functions must be called directly");
  }

  for (const [e, n] of nodes) {
    switch (e.k) {
      case "id": {
        if (!ts.isIdentifier(n)) break;
        const ds = declarations(c, n);
        if (ds.some(rxPrelude) && (ds.some(lib) || lookupOperation("prelude", "value", e.name))) {
          reference(n, "prelude", "value", e.name, e);
        } else if (ds.some(lib)) {
          reference(n, "global", "number", e.name, e);
        }
        break;
      }
      case "member": {
        if (!ts.isPropertyAccessExpression(n)) break;
        const kind = domain(c, at(n.expression));
        if (e.opt) allowed(n, "syntax", "optional", callee.has(e) ? "?.method()" : "?.field");
        if (kind === "string" || kind === "list" || kind === "number" || kind === "boolean") {
          if (e.p === "length") allowed(n, "property", kind, e.p);
          else reference(n, "method", kind, e.p, e);
        } else if (e.p === "message" && at(n.expression).getSymbol()?.getName() === "Error") {
          allowed(n, "property", "record", ".field");
        } else if (declarations(c, n.name).some(lib)) {
          const name = e.o.k === "id" ? `${e.o.name}.${e.p}` : e.p;
          refuse(n, name, "requires a checked, supported receiver");
        } else allowed(n, "property", "record", ".field");
        break;
      }
      case "index": {
        const access = projectedIndex(n);
        if (!access) break;
        if (e.opt) allowed(n, "syntax", "optional", "?.[]");
        const kind = domain(c, at(access.expression));
        if (kind === "string" || kind === "list") {
          allowed(n, "index", kind, "[]");
          // Otherwise JS's bracket notation can name an arbitrary method,
          // and is not the engine's indexed element operation.
          const index = at(access.argumentExpression);
          if (domain(c, index) !== "number") refuse(n, `${kind}.index`, "requires a numeric index");
        } else if (kind === "record") allowed(n, "index", "record", "[]");
        else refuse(n, `${kind}.index`, "requires a checked list, string or record receiver");
        break;
      }
      case "bin": allowed(n, "binary", e.op === "??" ? "optional" : ["-", "*", "/", "%"].includes(e.op) ? "number" : "value", e.op); break;
      case "un": allowed(n, "unary", e.op === "-" ? "number" : "value", e.op); break;
      case "if": allowed(n, "syntax", "value", "?:"); break;
      case "tpl": allowed(n, "syntax", "value", "template"); break;
      case "arr": allowed(n, "syntax", "list", "[]"); break;
      case "rec":
        allowed(n, "syntax", "record", "{}");
        if (e.fields.some(f => "spread" in f)) allowed(n, "syntax", "record", "...");
        break;
      case "spread": allowed(n, "syntax", "list", "..."); break;
    }
  }
}
