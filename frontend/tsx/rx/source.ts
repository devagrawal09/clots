// Authored metadata lives beside, not on, the checker AST. The upstream RX parser
// gives declarations and markup a line but does not give expressions a span.
export type SourceSpan = { start: number; end: number };
const texts = new WeakMap<object, string>();
const spans = new WeakMap<object, SourceSpan>();

export function withSource<T extends object>(node: T, source: string): T {
  texts.set(node, source);
  return node;
}

export const sourceOf = (node: object) => texts.get(node);
export const spanOf = (node: object) => spans.get(node);

/** Keep the innermost authored span when a lowering step passes an existing node through. */
export function withSpan<T extends object>(node: T, span: SourceSpan): T {
  if (!spans.has(node)) spans.set(node, { start: span.start, end: span.end });
  return node;
}
