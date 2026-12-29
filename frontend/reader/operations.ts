import ts from "typescript";
import type { Expr } from "#rx/src/ast.ts";
import { unwrap } from "./projection-map.ts";

// These are native handle commands, not JS value operations. The DOM type
// names are the authors' TS spellings, not a structural capability grant.
export const DOM_REFS = {
  input: { type: "HTMLInputElement", methods: ["focus", "blur", "select"] },
  textarea: { type: "HTMLTextAreaElement", methods: ["focus", "blur", "select"] },
  button: { type: "HTMLButtonElement", methods: ["focus", "blur"] },
} as const;
export type RefElement = keyof typeof DOM_REFS;
export const isRefElement = (name: string): name is RefElement => Object.hasOwn(DOM_REFS, name);

const domLib = (d: ts.Declaration) => /[/\\]lib\.dom(?:\.iterable)?\.d\.ts$/.test(d.getSourceFile().fileName);
type DOM = RefElement | "event" | "unsupported";

export function domKind(c: ts.TypeChecker, t: ts.Type, visited = new Set<ts.Type>()): DOM | undefined {
  if (visited.has(t)) return;
  visited.add(t);
  if (t.isUnionOrIntersection()) {
    const parts = t.types.filter(part => !(t.flags & ts.TypeFlags.Union) ||
      !(part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void)));
    const kinds = new Set(parts.map(part => domKind(c, part, new Set(visited))));
    if (kinds.size === 1) return kinds.values().next().value;
    if (t.isIntersection() && kinds.has("event") && kinds.size === 2 && kinds.has(undefined)) return "event";
    return [...kinds].some(Boolean) ? "unsupported" : undefined;
  }
  const sym = t.getSymbol();
  if (sym?.declarations?.some(d => domLib(d) && (ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d)))) {
    const ref = (Object.keys(DOM_REFS) as RefElement[]).find(key => DOM_REFS[key].type === sym.name);
    if (ref) return ref;
    // Include subclasses such as MouseEvent/InputEvent. Test the declaration
    // of the inherited Event member rather than a spelling or a user record.
    const target = c.getPropertyOfType(t, "currentTarget");
    if (target?.declarations?.some(d => domLib(d) && ts.isInterfaceDeclaration(d.parent) &&
      d.parent.name.text === "Event")) return "event";
    return "unsupported";
  }
  if (t.flags & ts.TypeFlags.Object && (t as ts.ObjectType).objectFlags & ts.ObjectFlags.ClassOrInterface) {
    if (c.getBaseTypes(t as ts.InterfaceType).some(t => domKind(c, t, visited))) return "unsupported";
  }
}

function parentExpression(n: ts.Expression): ts.Node {
  let p = n.parent;
  while (ts.isParenthesizedExpression(p)) p = p.parent;
  return p;
}

function directCall(n: ts.Expression): ts.CallExpression | undefined {
  const p = parentExpression(n);
  return ts.isCallExpression(p) && unwrap(p.expression) === n ? p : undefined;
}

function eventTarget(c: ts.TypeChecker, n: ts.Expression): "currentTarget" | "target" | undefined {
  if (!ts.isPropertyAccessExpression(n) || domKind(c, c.getTypeAtLocation(n.expression)) !== "event") return;
  if (n.name.text === "currentTarget" || n.name.text === "target") return n.name.text;
}

function ownFieldTarget(c: ts.TypeChecker, n: ts.Expression): boolean {
  if (!ts.isPropertyAccessExpression(n)) return false;
  const receiver = unwrap(n.expression);
  if (!ts.isIdentifier(receiver)) return false;
  // `target` is only the copied field when this is the field's own inline
  // handler. A compatible event type alone cannot establish where it fired.
  let handler = n.parent;
  while (handler && !ts.isFunctionLike(handler)) handler = handler.parent;
  if (!handler || !ts.isArrowFunction(handler)) return false;
  const binding = handler.parameters[0]?.name;
  if (!binding || !ts.isIdentifier(binding)) return false;
  const symbol = c.getSymbolAtLocation(binding);
  if (!symbol || symbol !== c.getSymbolAtLocation(receiver)) return false;
  const init = parentExpression(handler);
  if (!ts.isJsxExpression(init) || !ts.isJsxAttribute(init.parent)) return false;
  const attr = init.parent;
  if (!ts.isIdentifier(attr.name) || (attr.name.text !== "onInput" && attr.name.text !== "onChange")) return false;
  const site = attr.parent.parent;
  return ts.isIdentifier(site.tagName) && (site.tagName.text === "input" || site.tagName.text === "textarea");
}

export function isDOMCommand(c: ts.TypeChecker, n: ts.Expression): n is ts.PropertyAccessExpression {
  if (!ts.isPropertyAccessExpression(n)) return false;
  const receiver = unwrap(n.expression);
  const dom = domKind(c, c.getTypeAtLocation(receiver));
  return !!dom && isRefElement(dom) && !eventTarget(c, receiver) &&
    (DOM_REFS[dom].methods as readonly string[]).includes(n.name.text) && !!directCall(n);
}

export function isCopiedEvent(c: ts.TypeChecker, n: ts.Expression): boolean {
  const p = parentExpression(n);
  if (!ts.isPropertyAccessExpression(p) || unwrap(p.expression) !== n) return false;
  const target = eventTarget(c, n);
  if (target) return (p.name.text === "value" || p.name.text === "checked") &&
    (target === "currentTarget" || ownFieldTarget(c, n));
  if (domKind(c, c.getTypeAtLocation(n)) !== "event") return false;
  if (p.name.text === "preventDefault") return !!directCall(p);
  return !!eventTarget(c, p) && isCopiedEvent(c, p);
}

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
  prelude("log"),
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
  const logs: ts.Expression[] = [];
  for (const e of nodes.keys()) if (e.k === "call") callee.add(e.f);
  function allowed(n: ts.Node, form: Form, receiver: Domain, name: string) {
    const op = lookupOperation(form, receiver, name);
    if (!op || op.refusal) {
      refuse(n, op?.id ?? `${receiver}.${name}`, op?.refusal);
    }
  }
  function reference(n: ts.Expression, form: Form, receiver: Domain, name: string, e: Expr) {
    allowed(n, form, receiver, name);
    if (!callee.has(e)) refuse(n, `${receiver}.${name}`, "library functions must be called directly");
    if (form === "prelude" && name === "log") {
      logs.push(n);
      const call = directCall(n);
      const scalar = (t: ts.Type): boolean => t.isUnion() ? t.types.every(scalar) : !!(t.flags &
        (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike |
          ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void));
      if (!call || call.arguments.some(a => ts.isSpreadElement(a) || !scalar(at(a)))) {
        refuse(n, "prelude.log", "native logging requires scalar arguments (string, number, boolean, null or undefined)");
      }
    }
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
        const receiver = unwrap(n.expression);
        const dom = domKind(c, at(receiver));
        const target = eventTarget(c, receiver);
        if (dom || target) {
          if (isCopiedEvent(c, receiver)) break;
          // A foreign target is refused at `.target`, not at its child
          // property, regardless of that child's spelling.
          if (target === "target" && !ownFieldTarget(c, receiver)) break;
          // Let the outer observation report its actual field (rather than
          // also reporting the intermediate permitted event target).
          const parent = parentExpression(n);
          const selected = eventTarget(c, n);
          if ((selected === "currentTarget" || (selected === "target" && ownFieldTarget(c, n))) &&
            (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) &&
            unwrap(parent.expression) === n) break;
          const call = directCall(n);
          if (isDOMCommand(c, n)) {
            if (call?.arguments.length) refuse(n, `DOM method ${e.p}`, "takes no arguments");
          } else refuse(n, `DOM property ${e.p}`);
          break;
        }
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
        if (!ts.isElementAccessExpression(n)) break;
        const receiver = unwrap(n.expression);
        const target = eventTarget(c, receiver);
        if (target === "target" && !ownFieldTarget(c, receiver)) break;
        if (domKind(c, at(n.expression)) || target) {
          const key = unwrap(n.argumentExpression);
          refuse(n, `DOM property ${ts.isStringLiteral(key) ? key.text : key.getText()}`);
          break;
        }
        if (e.opt) allowed(n, "syntax", "optional", "?.[]");
        const kind = domain(c, at(n.expression));
        if (kind === "string" || kind === "list") {
          allowed(n, "index", kind, "[]");
          // Otherwise JS's bracket notation can name an arbitrary method,
          // and is not the engine's indexed element operation.
          const index = at(n.argumentExpression);
          if (domain(c, index) !== "number") refuse(n, `${kind}.index`, "requires a numeric index");
        } else allowed(n, "index", "record", "[]");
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
  return logs;
}
