import {attributeValues as values} from './attribute-values.mjs';
import {need} from './expressions.mjs';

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

export function checkAria(tag, attrs, env, button, role) {
  for (const name of Object.keys(attrs)) {
    if (!name.startsWith('aria-') || ['aria-hidden', 'aria-label', 'aria-pressed'].includes(name)) continue;
    need(false, `${name} on <${tag}>: its state or relationship is not implemented natively`);
  }
  if (!attrs['aria-pressed']) return;
  need(button && (!role?.native || role.native === 'Button'),
    `aria-pressed on <${tag}> is implemented only on native buttons with the button role`);
  const states = values(attrs['aria-pressed'], env);
  need(states?.every(value => [true, false, 'true', 'false', null, undefined].includes(value)),
    `aria-pressed on <${tag}> requires true, false or omission; mixed is not implemented natively`);
}

export function authoredRole(tag, kind, attrs, env, parent) {
  const e = attrs.role;
  if (!e) return;
  const words = values(e, env);
  need(words?.length === 1, `dynamic role on <${tag}>`);
  const value = words[0];
  if (value == null || value === false || value === '') return;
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
