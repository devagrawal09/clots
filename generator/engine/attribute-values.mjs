import {attributeKeywords} from '../../frontend/reader/elements.ts';
import {binding} from './expressions.mjs';

// Resolve immutable bindings and caller props, not a writable source's initial
// value. Checked literal domains can prove a keyword even through a callback.
export function attributeValues(e, env, seen = new Set()) {
  if (e.k === 'lit') return [e.v];
  const checked = attributeKeywords.get(e);
  if (seen.has(e)) return checked;
  const next = new Set(seen).add(e);
  const bound = binding(e, env);
  if (bound?.expr) return attributeValues(bound.expr, bound.env, next) ?? checked;
  if (bound?.memoExpr) return attributeValues(bound.memoExpr, bound.memoEnv, next) ?? checked;
  if (bound?.keywords) return bound.keywords;
  if (e.k === 'if') {
    const condition = attributeValues(e.c, env, next);
    if (condition?.length && condition.every(value => !!value === !!condition[0]))
      return attributeValues(condition[0] ? e.t : e.f, env, next);
    const yes = attributeValues(e.t, env, next), no = attributeValues(e.f, env, next);
    if (yes && no) return [...new Set([...yes, ...no])];
  }
  return checked;
}
