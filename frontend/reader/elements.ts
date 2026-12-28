// HTML names accepted by the native renderer. Roles use Blood's vocabulary;
// inline styling does not imply an HTML layout or a browser accessibility tree.
type Kind = 'container' | 'text' | 'inline' | 'button' | 'field';
export const elements = new Map<string,{kind:Kind, role:string}>();
// Finite checked JSX keyword domains, before value lowering erases literal types.
export const attributeKeywords = new WeakMap<object, readonly (string | undefined)[]>();
function define(tags:string, kind:Kind, role:string) {
  for (const tag of tags.split(' ')) elements.set(tag,{kind,role});
}
define('html body main header footer nav section article aside address div search hgroup figure figcaption form fieldset legend blockquote summary menu dl dt dd table caption colgroup col thead tbody tfoot tr th td', 'container', 'Group');
define('dialog', 'container', 'Dialog');
define('ul ol', 'container', 'List');
define('li', 'container', 'ListItem');
define('p pre label output', 'text', 'Label');
define('h1 h2 h3 h4 h5 h6', 'text', 'Heading');
define('a abbr b bdi bdo cite code data del dfn em i ins kbd mark q rp rt ruby s samp small span strong sub sup time u var wbr', 'inline', 'Label');
define('button', 'button', 'Button');
define('br hr', 'container', 'Group');
define('input textarea', 'field', 'TextField');
