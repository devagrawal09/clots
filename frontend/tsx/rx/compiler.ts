// The pinned upstream checker, module loader and compiler. tsx/rx/ is the only part of this package that imports the
// upstream checkout (package.json "#rx/*" -> ./upstream/ref/*).
import { parseProgram as parseRx } from "#rx/src/parse.ts";
import { loadModules as loadRx } from "#rx/src/modules.ts";
import { withSource } from "./source.ts";
export { parseStmts, parseDeclarations, viewStart, ParseError, type JsDecl } from "#rx/src/parse.ts";
export { check, checkWithSignature, checkModules, type ModSig } from "#rx/src/check.ts";
export { CheckError, type Diagnostic } from "#rx/src/errors.ts";
export { joinPath, singleModule, type ModuleSet } from "#rx/src/modules.ts";
export { printSignature } from "#rx/src/signature.ts";
export { compile, compileModules } from "#rx/compile/emit.ts";
export { lowerViews, STRING_RENDERER, type Target } from "#rx/compile/jsx.ts";

/** Upstream main spells `optimistic x := e` as `guess x := e` (07 decision 18). The pinned parser only knows the old
 *  word, so the new one is respelled before parsing: same statement, same plan step. Strings, templates and comments
 *  are left alone, and so is a name that merely happens to be `guess`. */
const lex = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|[A-Za-z_$][\w$]*|[^\s]/g;
export function respellGuess(source: string): string {
  const tokens = [...source.matchAll(lex)];
  let out = '', at = 0;
  tokens.forEach((t, i) => {
    const next = tokens[i + 1]?.[0], prev = tokens[i - 1]?.[0];
    if (t[0] !== 'guess' || !next || !/^[A-Za-z_$]/.test(next) || next === 'in' || next === 'of' || prev === '.' || prev === 'let' || prev === 'const') return;
    out += source.slice(at, t.index) + 'optimistic';
    at = t.index + t[0].length;
  });
  return out + source.slice(at);
}

export const parseProgram = (source: string) => withSource(parseRx(respellGuess(source)), source);

export function loadModules(entry: string, read: (path: string) => string | undefined) {
  const sources = new Map<string, string>();
  const set = loadRx(entry, path => {
    const source = read(path);
    if (source !== undefined) sources.set(path, source);
    return source === undefined || !path.endsWith('.rx') ? source : respellGuess(source);
  });
  for (const [file, program] of set.programs) {
    const source = sources.get(file);
    if (source !== undefined) withSource(program, source);
  }
  return set;
}
