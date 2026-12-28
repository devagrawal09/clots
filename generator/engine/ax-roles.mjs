import * as markup from '../../frontend/reader/elements.ts';
import {binding, need} from './expressions.mjs';

const roles = new Map([
  ['group', 'Group'], ['grid', 'Grid'], ['list', 'List'], ['listitem', 'ListItem'],
  ['heading', 'Heading'], ['button', 'Button'], ['textbox', 'TextField'],
  ['switch', 'Switch'], ['dialog', 'Dialog'], ['radio', 'RadioButton'], ['img', 'Image'],
]);
const contentRoles = new Set(['heading', 'button', 'switch', 'radio']);
const landmarks = new Set(['banner', 'complementary', 'contentinfo', 'form', 'main', 'navigation', 'region', 'search']);
const ownsPresentationalChildren = new Set(['ul', 'ol', 'menu', 'dl', 'table', 'thead', 'tbody', 'tfoot', 'tr']);
const globalAria = new Set(['aria-atomic', 'aria-braillelabel', 'aria-brailleroledescription', 'aria-busy',
  'aria-controls', 'aria-current', 'aria-describedby', 'aria-description', 'aria-details', 'aria-disabled',
  'aria-dropeffect', 'aria-errormessage', 'aria-flowto', 'aria-grabbed', 'aria-hidden', 'aria-keyshortcuts',
  'aria-label', 'aria-labelledby', 'aria-live', 'aria-owns', 'aria-relevant', 'aria-roledescription']);

// Read statically knowable attribute values, never a mutable signal's initial
// value. Checked keyword domains can also prove a single value.
function values(e, env, seen = new Set()) {
  if (e.k === 'lit') return [e.v];
  const keywords = () => markup.attributeKeywords?.get(e);
  if (seen.has(e)) return keywords();
  const next = new Set(seen).add(e);
  const bound = binding(e, env);
  if (bound?.expr) return values(bound.expr, bound.env, next) ?? keywords();
  if (bound?.memoExpr) return values(bound.memoExpr, bound.memoEnv, next) ?? keywords();
  if (bound?.keywords) return bound.keywords;
  if (e.k === 'if') {
    if (e.c.k === 'lit') return values(e.c.v ? e.t : e.f, env, next);
    const yes = values(e.t, env, next), no = values(e.f, env, next);
    if (yes && no) return [...new Set([...yes, ...no])];
  }
  return keywords();
}

export function authoredRole(tag, kind, attrs, env, parent) {
  const e = attrs.role;
  if (!e) return;
  const words = values(e, env);
  need(words?.length === 1, `dynamic role on <${tag}>`);
  const value = words[0];
  if (value == null || value === '') return;
  need(typeof value === 'string', `role ${String(value)} on <${tag}> is not in the native role vocabulary`);
  const role = value.trim().split(/[\t\n\f\r ]+/u)[0].toLowerCase();
  if (!role) return;
  // Dev-approved difference: leave the ordinary role and accessible text,
  // without asserting a live region or emitting an announcement.
  if (role === 'alert' || role === 'status') return;
  if (kind === 'container' && landmarks.has(role)) return {native:'Group', fromContent:false};
  if (role === 'none' || role === 'presentation') {
    // ARIA presentation does not hide the node's descendants; browsers
    // ignore the override itself on interactive or globally ARIA-named nodes.
    if (kind === 'button' || kind === 'field' || Object.keys(attrs).some(name => globalAria.has(name))) return;
    need(!ownsPresentationalChildren.has(tag), `role ${role} on <${tag}> requires presentational child inheritance not in the native role vocabulary`);
    return {presentation:true};
  }
  need(roles.has(role), `role ${role} on <${tag}> is not in the native role vocabulary`);
  if (role === 'listitem') need(tag === 'li' || (parent.axRole ?? parent.role) === 'List',
    `role ${role} on <${tag}> needs a list parent`);
  return {native:roles.get(role), fromContent:contentRoles.has(role)};
}
