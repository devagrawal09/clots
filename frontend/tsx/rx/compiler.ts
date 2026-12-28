// The pinned upstream checker, module loader and compiler. tsx/rx/ is the only part of this package that imports the
// upstream checkout (package.json "#rx/*" -> ./upstream/ref/*).
import { parseProgram as parseRx } from "#rx/src/parse.ts";
import { loadModules as loadRx } from "#rx/src/modules.ts";
import { withSource } from "./source.ts";
import { legacyGuesses } from "../../rx-source.mjs";
export { parseStmts, parseDeclarations, viewStart, ParseError, type JsDecl } from "#rx/src/parse.ts";
export { check, checkWithSignature, checkModules, type ModSig } from "#rx/src/check.ts";
export { CheckError, type Diagnostic } from "#rx/src/errors.ts";
export { joinPath, singleModule, type ModuleSet } from "#rx/src/modules.ts";
export { printSignature } from "#rx/src/signature.ts";
export { compile, compileModules } from "#rx/compile/emit.ts";
export { lowerViews, STRING_RENDERER, type Target } from "#rx/compile/jsx.ts";

export const parseProgram = (source: string) => withSource(parseRx(legacyGuesses(source)), source);

export function loadModules(entry: string, read: (path: string) => string | undefined) {
  const sources = new Map<string, string>();
  const set = loadRx(entry, path => {
    const source = read(path);
    if (source !== undefined) sources.set(path, source);
    return source === undefined || !path.endsWith('.rx') || path.endsWith('.d.rx') ? source : legacyGuesses(source);
  });
  for (const [file, program] of set.programs) {
    const source = sources.get(file);
    if (source !== undefined) withSource(program, source);
  }
  return set;
}
