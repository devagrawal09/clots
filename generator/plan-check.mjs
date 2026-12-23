// Dependency-free reader for this generated schema, not a general JSON Schema engine.
import { readFileSync } from 'node:fs';
const schema = JSON.parse(readFileSync(new URL('plan.schema.json', import.meta.url), 'utf8'));
const own = Object.hasOwn;
const pointer = (base, key) => base + '/' + String(key).replaceAll('~', '~0').replaceAll('/', '~1');
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const matches = (s, v) => s.enum ? s.enum.includes(v) : v === s.const;
const typeOf = v => Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : v === null ? 'null' : typeof v;
function fail(code, path, why, node, field) {
  const err = new Error(`Plan ${path || '<root>'}: ${why}`);
  Object.assign(err, { code, path, op: node?.op, field });
  throw err;
}

// Unions are disjoint by primitive type, tag and/or required member names.
// Select before descending, so no rejected branch fires a consumer hook.
function select(variants, v, path, parent, field) {
  const resolve = s => s.$ref ? schema.$defs[s.$ref.slice(8)] : s;
  const candidates = variants.filter(s => resolve(s).type === typeOf(v));
  if (!candidates.length) fail('type', path, `expected ${[...new Set(variants.map(s => resolve(s).type))].join(' or ')}`, parent, field);
  if (candidates.length === 1) return candidates[0];
  let options = candidates;
  for (const key of ['version', 'op', 'kind', 'k']) {
    if (!options.every(s => own(resolve(s).properties, key))) continue;
    if (!own(v, key)) fail('missing', pointer(path, key), `missing ${key}`, v, key);
    options = options.filter(s => matches(resolve(s).properties[key], v[key]));
    if (!options.length) fail(key === 'op' && typeof v[key] === 'string' ? 'unknown-op' : 'type',
      pointer(path, key), `unknown ${key} ${JSON.stringify(v[key])}`, v, key);
    if (options.length === 1) return options[0];
  }
  // e.g. optimistic.value vs optimistic.updater, or path.key vs path.index.
  // Keep evidence from keys still present after a required field goes missing
  // (e.g. a call with `prop` but no `args` is not an `action` call).
  const compatible = options.filter(s => Object.keys(v).every(k => own(resolve(s).properties, k)));
  if (compatible.length) options = compatible;
  const missing = s => resolve(s).required.filter(key => !own(v, key));
  const best = options.filter(s => !missing(s).length);
  if (!best.length) {
    const keys = [...new Set(options.flatMap(missing))];
    fail('missing', pointer(path, keys[0]), `missing member; alternatives: ${keys.join(', ')}`, v, keys[0]);
  }
  // Supplying both alternatives is an extra-field error on the first variant.
  return best[0];
}

/** Validate parsed plan JSON. Optional consumer hook runs postorder for named
 * definitions (no output should be produced until the whole call succeeds). */
export function validatePlan(plan, visit) {
  function check(s, v, path, parent, field) {
    if (s.$ref) {
      const name = s.$ref.slice(8);
      check(schema.$defs[name], v, path, parent, field);
      visit?.(name.replace(/^(Plan|Expression|Lambda|PathSegment|Step|View|Memo|Host)(20|21)$/, '$1'), v, path);
    } else if (s.oneOf) {
      check(select(s.oneOf, v, path, parent, field), v, path, parent, field);
    } else if (s.enum || own(s, 'const')) {
      if (!matches(s, v)) fail('type', path, `expected ${JSON.stringify(s.enum ?? s.const)}`, parent, field);
    } else if (s.type === 'object') {
      if (!record(v)) fail('type', path, 'expected object', parent, field);
      const childOf = key => s.properties && own(s.properties, key) ? s.properties[key] : s.additionalProperties;
      for (const key of Object.keys(v)) if (!childOf(key))
        fail('extra', pointer(path, key), `unexpected ${key}`, v, key);
      for (const key of s.required ?? []) if (!own(v, key))
        fail('missing', pointer(path, key), `missing ${key}`, v, key);
      for (const key of Object.keys(v)) {
        check(childOf(key), v[key], pointer(path, key), v, key);
      }
    } else if (s.type === 'array') {
      if (!Array.isArray(v)) fail('type', path, 'expected array', parent, field);
      if (v.length < s.minItems || v.length > s.maxItems)
        fail('type', path, `expected ${s.maxItems} items`, parent, field);
      for (let i = 0; i < v.length; i++) check(s.prefixItems?.[i] ?? s.items, v[i], pointer(path, i), v, i);
    } else if (s.type !== typeOf(v)) fail('type', path, `expected ${s.type}`, parent, field);
  }
  check(schema, plan, '', undefined, undefined);
}
