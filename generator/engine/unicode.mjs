import {quote} from './expressions.mjs';

// The compiler runs on JS. Derive Unicode case data from that same runtime,
// not the host locale, including full multi-scalar mappings. Each entry is
// a scalar, its mapping, and a delimiter. Properties use inclusive ranges.
let cached;
export function unicodeTables() {
  if (cached) return cached;
  let lower = '', upper = '', properties = '', start = 0, prior = 0;
  for (let cp = 0; cp <= 0x110000; cp++) {
    const c = cp === 0x110000 ? '' : String.fromCodePoint(cp);
    const l = c.toLowerCase(), u = c.toUpperCase();
    if (l !== c) lower += c + l + '\x01';
    if (u !== c) upper += c + u + '\x01';
    const kind = /\p{Case_Ignorable}/u.test(c) ? 2 : /\p{Cased}/u.test(c) ? 1 : 0;
    if (kind !== prior) {
      if (prior) properties += String.fromCodePoint(start, cp - 1, prior);
      prior = kind;
      start = cp;
    }
  }
  cached = `priv fn case_data(upper: bool) -> str { if upper { ${quote(upper)} } else { ${quote(lower)} } }
priv fn case_properties() -> str { ${quote(properties)} }`;
  return cached;
}
