import {parseProgram} from '#rx/src/parse.ts';

// The ref parser now calls an optimistic write `guess`. Keep the previous
// spelling readable while old apps and fixtures coexist with the new pin.
// Ask the pinned parser which candidates are actually writes: the same
// spelling may occur in a comment, string, template or raw JSX text.
export function legacyGuesses(source, parse = parseProgram) {
  const candidates = [...source.matchAll(/(?<![\w$.])optimistic([ \t]+)([A-Za-z_$][\w$]*)(?=[ \t]*(?::=|\.|\[))/g)];
  if (candidates.length === 0) return source;

  let prefix = '__clotsLegacyGuess';
  while (source.includes(prefix)) prefix += '_';
  const rewrite = render => {
    let output = '', at = 0;
    candidates.forEach((match, i) => {
      output += source.slice(at, match.index) + render(match, i);
      at = match.index + match[0].length;
    });
    return output + source.slice(at);
  };
  const targets = new Set();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.k === 'optimistic') targets.add(node.target.name);
    Object.values(node).forEach(visit);
  }
  try {
    visit(parse(rewrite((match, i) => `guess${match[1]}${prefix}${i}`)));
  } catch {
    return source; // The caller reports syntax errors against the original text.
  }
  return rewrite((match, i) => targets.has(`${prefix}${i}`)
    ? `guess     ${match[1]}${match[2]}` : match[0]);
}
