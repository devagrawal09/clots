import type {Decl, Program} from '#rx/src/ast.ts';

// The checked AST is the operation vocabulary. Preserve object identity through
// lowering: two occurrences on one source line need not have the same type.
export type Type =
  | {kind: 'number' | 'string' | 'boolean' | 'void' | 'unknown'}
  | {kind: 'record'; fields: Record<string, Type>}
  | {kind: 'array' | 'optional'; item: Type}
  | {kind: 'fn'; params: Type[]; result: Type};

// Host result mode is deliberately separate from local callable types.
export type HostSignature = Extract<Type, {kind: 'fn'}> & {mode: 'plain' | 'promise' | 'stream'};

export type Plan = {
  entry: string;
  modules: Map<string, Program>;
  types: Map<object, Type>;
  // Projected lexical declaration order already accounts for forward reads.
  order: Map<object, number>;
  // .d.rx import declaration → local binding → checked mode and wire signature.
  hosts: Map<Decl, Map<string, HostSignature>>;
};
