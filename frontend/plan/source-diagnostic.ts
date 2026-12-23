import type { ModuleSet } from '../tsx/rx/compiler.ts';
import { sourceOf, spanOf, type SourceSpan } from '../tsx/rx/source.ts';

export type PlanPosition = {
  file: string;
  line: number;
  column: number;
  precision: 'exact' | 'enclosing';
  /** UTF-16 offsets, present if the caller supplied authored source. */
  start?: number;
  end?: number;
};

export class PlanSourceError extends Error {
  readonly location: PlanPosition;
  constructor(message: string, location: PlanPosition, options?: ErrorOptions) {
    super(message, options);
    this.name = 'PlanSourceError';
    this.location = location;
  }
  override toString(): string {
    const { file, line, column, precision } = this.location;
    return `${file}:${line}:${column}: ${this.message}${precision === 'enclosing' ? ' (enclosing source position)' : ''}`;
  }
}

type NodeInfo = { k?: string; name?: string; tag?: string; line?: number; v?: unknown; op?: string; p?: string; f?: NodeInfo; i?: NodeInfo; e?: NodeInfo };
type Token = SourceSpan & { text: string };
// A diagnostic-only token scan, not another RX parser. Comments, strings and
// template text cannot impersonate unsupported operators, members or literals.
const lex = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|[A-Za-z_$][\w$]*|\d[\d_]*(?:\.\d+)?|\.\.\.|===|!==|\?\.|\?\?|\|\||&&|==|!=|>=|<=|=>|:=|[^\s]/g;
const positioned = (n: NodeInfo) => typeof n.line === 'number';
const is = (t: Token | undefined, text: string) => t?.text === text;

function tokenHint(node: NodeInfo): ((tokens: Token[], i: number) => boolean) | undefined {
  if (node.k === 'lit') {
    if (typeof node.v === 'number') return (ts, i) => /^\d/.test(ts[i].text) && Number(ts[i].text.replaceAll('_', '')) === node.v;
    if (node.v === null || node.v === undefined || typeof node.v === 'boolean') return (ts, i) => is(ts[i], String(node.v));
    if (typeof node.v === 'string') return (ts, i) => stringToken(ts[i]) === node.v;
  }
  if ((node.k === 'bin' || node.k === 'un') && node.op) return (ts, i) => is(ts[i], node.op!);
  if (node.k === 'call') {
    const f = node.f;
    if (f?.k === 'member') return (ts, i) => is(ts[i], f.p!) && ['.', '?.'].includes(ts[i - 1]?.text) && is(ts[i + 1], '(');
    if (f?.k === 'id') return (ts, i) => is(ts[i], f.name!) && is(ts[i + 1], '(') && !['.', '?.'].includes(ts[i - 1]?.text);
    if (f?.k === 'index' && f.i?.k === 'lit' && typeof f.i.v === 'string')
      return (ts, i) => stringToken(ts[i]) === f.i!.v && is(ts[i - 1], '[') && is(ts[i + 1], ']') && is(ts[i + 2], '(');
  }
  if (node.k === 'member' && node.p) return (ts, i) => is(ts[i], node.p!) && ['.', '?.'].includes(ts[i - 1]?.text);
  if (node.k === 'el') return (ts, i) => is(ts[i], '<') && is(ts[i + 1], node.tag || '>');
  if (node.k === 'style') return (ts, i) => is(ts[i], '<') && is(ts[i + 1], 'style');
  if (node.k === 'mif' || node.k === 'mfor' || node.k === 'sif') return (ts, i) => is(ts[i], node.k === 'mfor' ? 'for' : 'if');
  if (node.k === 'read') return (ts, i) => is(ts[i], '{');
  if (node.k === 'eq' || node.k === 'id') return (ts, i) => is(ts[i], node.name!);
  if (!node.k && node.name) return (ts, i) => is(ts[i], node.name!) && is(ts[i + 1], '=');
  if (node.k === 'let') return (ts, i) => ['let', 'const'].includes(ts[i].text) && is(ts[i + 1], node.name!);
  if (['component', 'import', 'source', 'action', 'fn', 'effect', 'provide', 'context', 'error',
       'portal', 'loading', 'errored', 'catch', 'throw', 'return', 'try', 'refresh', 'affects',
       'optimistic', 'await', 'pending', 'latest', 'draft', 'pre', 'peek', 'use'].includes(node.k ?? ''))
    return (ts, i) => is(ts[i], node.k!) && (!node.name || is(ts[i + 1], node.name));
}

const stringToken = (t: Token) => /^["']/.test(t.text) ? t.text.slice(1, -1).replace(/\\([\s\S])/g, '$1') : undefined;
/** Find the AST path and next native RX line after the enclosing declaration/markup.
 * No guessed coordinates are attached to cloned/synthetic nodes. */
function pathIn(root: object | undefined, target: object | undefined) {
  const path: object[] = [];
  if (!root || !target) return path;
  const visit = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false;
    path.push(node);
    if (node === target || Object.values(node).some(visit)) return true;
    path.pop();
    return false;
  };
  visit(root);
  return path;
}

function nextLine(path: object[], index: number, after: number): number | undefined {
  const firstLater = (node: unknown): number | undefined => {
    if (!node || typeof node !== 'object') return;
    const line = (node as NodeInfo).line;
    if (line !== undefined && line > after) return line;
    for (const child of Object.values(node)) {
      const hit = firstLater(child);
      if (hit !== undefined) return hit;
    }
  };
  for (let i = index; i > 0; i--) {
    const siblings = Object.values(path[i - 1]);
    for (const sibling of siblings.slice(siblings.indexOf(path[i]) + 1)) {
      const line = firstLater(sibling);
      if (line !== undefined) return line;
    }
  }
}

function rxSpan(source: string, lines: number[], path: object[], target: object) {
  const index = path.findLastIndex(n => positioned(n as NodeInfo));
  if (index < 0) return;
  const anchor = path[index] as NodeInfo;
  const line = anchor.line!;
  const lo = lines[line - 1], hi = lines[(nextLine(path, index, line) ?? lines.length + 1) - 1] ?? source.length;
  const tokens = [...source.slice(lo, hi).matchAll(lex)]
    .filter(m => !m[0].startsWith('//') && !m[0].startsWith('/*'))
    .map(m => ({ text: m[0], start: lo + m.index, end: lo + m.index + m[0].length }));
  const onLine = (t: Token) => t.start < (lines[line] ?? source.length);
  const anchorHint = tokenHint(anchor);
  const closeBrace = (start: number) => {
    let depth = 0;
    for (let i = start; i < tokens.length; i++) {
      if (tokens[i].text === '{') depth++;
      else if (tokens[i].text === '}' && --depth === 0) return i;
    }
    return -1;
  };
  let matches = tokens.filter((t, i) => onLine(t) && anchorHint?.(tokens, i));
  // Same-line read holes need not all collapse to the enclosing line. A
  // literal hole, for example, can be matched to the whole `{literal}`.
  if (anchor.k === 'read' && matches.length > 1 && anchor.e?.k === 'lit') {
    const hint = tokenHint(anchor.e);
    if (hint) matches = matches.filter(t => {
      const i = tokens.indexOf(t);
      return is(tokens[i + 2], '}') && hint(tokens, i + 1);
    });
  }
  let enclosing = matches.length === 1 ? matches[0] : tokens.find(onLine);
  if (!enclosing) return;
  if (target === anchor && matches.length === 1) {
    const i = tokens.indexOf(enclosing);
    const end = anchor.k === 'read' ? tokens[closeBrace(i)]?.end ?? enclosing.end :
      anchor.k === 'style' && is(tokens[i + 2], '>') ? tokens[i + 2].end :
      anchor.k === 'el' ? tokens[i + 1].end : enclosing.end;
    return { span: { start: enclosing.start, end }, precision: 'exact' as const };
  }
  if (target !== anchor) {
    const hint = tokenHint(target as NodeInfo);
    let scope = tokens.slice(tokens.indexOf(enclosing) + (matches.length === 1 ? 1 : 0));
    // A multiline element's opening tag owns its attributes, not its children.
    if (anchor.k === 'el' && matches.length === 1) {
      let depth = 0;
      const attr = path[index + 2] as NodeInfo | undefined; // element → attrs → attribute
      const attrHint = attr && tokenHint(attr);
      const attrs: Token[] = [];
      const close = scope.findIndex((t, i) => {
        if (depth === 0 && attrHint?.(scope, i)) attrs.push(t);
        if (t.text === '{') depth++;
        else if (t.text === '}') depth--;
        return t.text === '>' && depth === 0;
      });
      if (close >= 0) scope = scope.slice(0, close);
      if (attrs.length === 1) {
        const [attribute] = attrs;
        if (target === attr) return { span: attribute, precision: 'exact' as const };
        const i = tokens.indexOf(attribute) + 2;
        if (is(tokens[i], '{')) {
          const end = closeBrace(i);
          if (end >= 0) { scope = tokens.slice(i + 1, end); enclosing = attribute; }
        } else if (tokens[i]) { scope = [tokens[i]]; enclosing = attribute; }
      }
    } else if (matches.length === 1 && (anchor.k === 'eq' || anchor.k === 'source' || anchor.k === 'read' ||
               anchor.k === 'action' || anchor.k === 'fn' || anchor.k === 'effect')) {
      const ownBlock = ['action', 'fn', 'effect'].includes(anchor.k);
      let depth = 0;
      const close = scope.findIndex(t => {
        if (['{', '[', '('].includes(t.text)) depth++;
        else if (['}', ']', ')'].includes(t.text)) {
          if (depth === 0 || (--depth === 0 && ownBlock && t.text === '}')) return true;
        }
        return t.text === ';' && depth === 0;
      });
      if (close >= 0) scope = scope.slice(0, close);
    }
    const hits = scope.filter((_, i) => hint?.(scope, i));
    // Ambiguity is not a reason to pick the first occurrence. In particular a
    // template may contain interpolations this scan cannot align with the AST.
    if (hits.length === 1 && !scope.some(t => t.text.startsWith('`')))
      return { span: hits[0], precision: 'exact' as const };
  }
  return { span: enclosing, precision: 'enclosing' as const };
}

export function planDiagnostics(set: ModuleSet) {
  const position = (file: string, node?: object, fallbackLine = 1): PlanPosition => {
    const program = set.programs.get(file);
    const source = program && sourceOf(program);
    const path = pathIn(program, node);
    const line = Math.max(1, path.map(n => (n as NodeInfo).line).findLast(l => l !== undefined) ?? (node as NodeInfo | undefined)?.line ?? fallbackLine);
    if (source === undefined) return { file, line, column: 1, precision: 'enclosing' };
    const lines = [0, ...Array.from(source.matchAll(/\n/g), m => m.index + 1)];
    const exact = node && spanOf(node);
    const found = exact ? { span: exact, precision: 'exact' as const } :
      node && !file.endsWith('.tsx') ? rxSpan(source, lines, path, node) : undefined;
    const inherited = !found && path.map(spanOf).findLast(s => s !== undefined);
    const start = found?.span.start ?? (inherited || undefined)?.start ?? (lines[line - 1] ?? 0);
    const end = found?.span.end ?? (inherited || undefined)?.end ?? start;
    const row = lines.findLastIndex(offset => offset <= start);
    return { file, line: row + 1, column: start - lines[row] + 1, precision: found?.precision ?? 'enclosing', start, end };
  };
  return (message: string, node?: object, file = set.entry, line?: number, options?: ErrorOptions): never => {
    throw new PlanSourceError(message, position(file, node, line), options);
  };
}
