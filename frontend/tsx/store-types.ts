import type { Node, Span } from "oxc-parser/src-js/index";
import { sameType, type Type } from "../plan/types.ts";
import { isStoreTypeDeclaration } from "./subset.ts";

type Fail = (at: Span, message: string) => never;
type Declaration = Extract<Node, { type: "TSInterfaceDeclaration" | "TSTypeAliasDeclaration" }>;
type TypeScope = { declarations: Map<string, Declaration>; parent?: TypeScope };

export function collectStoreTypes(nodes: Node[], fail: Fail, parent?: TypeScope): TypeScope {
  const declarations = new Map<string, Declaration>();
  for (const n of nodes) {
    if (!isStoreTypeDeclaration(n)) continue;
    if (n.declare || n.typeParameters || (n.type === "TSInterfaceDeclaration" && n.extends.length))
      fail(n, "Store types require plain local aliases or interfaces without parameters or inheritance");
    if (declarations.has(n.id.name))
      fail(n, "Duplicate local store type: " + n.id.name);
    declarations.set(n.id.name, n);
  }
  return { declarations, parent };
}

function unparen(n: Node): Node {
  while (n.type === "TSParenthesizedType") n = n.typeAnnotation;
  return n;
}

/** Resolve only explicitly written types; this is not a TypeScript checker or a seed inference pass. */
export function declaredStoreArray(
  annotations: { argument?: Node; assertion?: Node; tuple?: Node },
  scope: TypeScope,
  fail: Fail,
): Type | undefined {
  const resolving = new Set<Declaration>();
  const read = (n: Node, types: TypeScope, position: "root" | "item" | "field"): Type => {
    n = unparen(n);
    if (n.type === "TSTypeReference" && n.typeName.type === "Identifier") {
      const name = n.typeName.name;
      for (let owner: TypeScope | undefined = types; owner; owner = owner.parent) {
        const d = owner.declarations.get(name);
        if (!d) continue;
        if (n.typeArguments) return fail(n, "Store types do not support generic local aliases");
        if (resolving.has(d)) return fail(n, "Recursive local store type: " + name);
        resolving.add(d);
        const type = read(d.type === "TSInterfaceDeclaration" ? d.body : d.typeAnnotation, owner, position);
        resolving.delete(d);
        return type;
      }
      if (name !== "Array" || n.typeArguments?.params.length !== 1)
        return fail(n, "Unsupported store type reference: " + name + " (expected a local type or Array<T>)");
      if (position !== "root") return fail(n, "Nested arrays are not supported in a declared store array");
      return { k: "array", item: read(n.typeArguments.params[0], types, "item") };
    }
    if (n.type === "TSArrayType") {
      if (position !== "root") return fail(n, "Nested arrays are not supported in a declared store array");
      return { k: "array", item: read(n.elementType, types, "item") };
    }
    if (n.type === "TSUnionType")
      return fail(n, "Unions are not supported in a declared store array");
    if (position === "root") return fail(n, "The declared store type must be a root array");
    if (n.type === "TSNumberKeyword") return { k: "number" };
    if (n.type === "TSStringKeyword") return { k: "string" };
    if (n.type === "TSBooleanKeyword") return { k: "boolean" };
    if (n.type === "TSTypeLiteral" || n.type === "TSInterfaceBody") {
      if (position === "field") return fail(n, "Nested records are not supported in a declared store array");
      const fields = new Map<string, Type>();
      for (const f of n.type === "TSTypeLiteral" ? n.members : n.body) {
        if (f.type === "TSPropertySignature" && f.optional)
          return fail(f, "Optional fields are not supported in a declared store array");
        if (f.type !== "TSPropertySignature" || f.computed || f.readonly ||
            f.key.type !== "Identifier" || !f.typeAnnotation ||
            !/^[A-Za-z_$][\w$]*$/.test(f.key.name) ||
            ["__proto__", "constructor", "prototype"].includes(f.key.name))
          return fail(f, "Store records require explicit, required identifier data properties");
        if (fields.has(f.key.name)) return fail(f, "Duplicate store record field: " + f.key.name);
        fields.set(f.key.name, read(f.typeAnnotation.typeAnnotation, types, "field"));
      }
      return { k: "record", fields: [...fields] };
    }
    return fail(n, position === "field"
      ? "Store record fields must be number, string, or boolean"
      : "Store array items must be number, string, boolean, or a flat record");
  };

  const readTuple = (at: Node): Type => {
    const n = unparen(at);
    const invalid = () => fail(at, "Store tuple annotation must be [T[], (update: (draft: T[]) => void) => void]");
    const tupleItem = (element: Node) => element.type === "TSNamedTupleMember" && !element.optional
      ? element.elementType
      : element;
    const functionParam = (node: Node): Node | undefined => {
      const fn = unparen(node);
      if (fn.type !== "TSFunctionType" || fn.typeParameters || fn.params.length !== 1)
        return;
      const [param] = fn.params;
      if (param.type === "Identifier" && !param.optional) return param.typeAnnotation?.typeAnnotation;
    };
    if (n.type !== "TSTupleType" || n.elementTypes.length !== 2) return invalid();
    const [source, setter] = n.elementTypes.map(tupleItem);
    const fn = unparen(setter);
    const updater = functionParam(fn);
    if (!updater || fn.type !== "TSFunctionType" || unparen(fn.returnType.typeAnnotation).type !== "TSVoidKeyword")
      return invalid();
    const callback = unparen(updater);
    const draft = functionParam(callback);
    if (!draft || callback.type !== "TSFunctionType") return invalid();
    const type = read(source, scope, "root");
    if (!sameType(type, read(draft, scope, "root"))) return invalid();
    const result = unparen(callback.returnType.typeAnnotation);
    // Solid's setter also accepts an updater returning the store or void. This is a callback signature,
    // not a union in the source schema. The runtime lowering still only accepts draft mutations.
    if (result.type !== "TSVoidKeyword") {
      if (result.type !== "TSUnionType" || result.types.length !== 2) return invalid();
      const [a, b] = result.types.map(unparen);
      const array = a.type === "TSVoidKeyword" ? b : b.type === "TSVoidKeyword" ? a : undefined;
      if (!array || !sameType(type, read(array, scope, "root"))) return invalid();
    }
    return type;
  };

  let type: Type | undefined;
  for (const at of [annotations.argument, annotations.assertion, annotations.tuple]) {
    if (!at) continue;
    const next = at === annotations.tuple ? readTuple(at) : read(at, scope, "root");
    if (type && !sameType(type, next)) return fail(at, "Conflicting store array annotations");
    type ??= next;
  }
  return type;
}

/** RX source declarations hold the full array type, in the grammar read by eval/interface.ts. */
export function printStoreType(type: Type): string {
  switch (type.k) {
    case "array": return printStoreType(type.item) + "[]";
    case "record": return "{ " + type.fields.map(([key, value]) => key + ": " + printStoreType(value)).join("; ") + " }";
    default: return type.k;
  }
}
