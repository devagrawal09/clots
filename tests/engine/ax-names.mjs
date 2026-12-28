// Name projection for the headless control oracle, not a full implementation
// of AccName or CSS. Chromium independently checks these expectations.
const blockTags = new Set(('html body main header footer nav section article aside address div form fieldset legend ' +
  'blockquote details summary dl dt dd table caption colgroup thead tbody tfoot tr th td ul ol li ' +
  'p pre h1 h2 h3 h4 h5 h6 hr').split(' '));
const space = value => String(value ?? '').replace(/[\t\n\f\r ]+/g, ' ');
const contentText = value => space(value).replace(/^ | $/g, '');
const children = node => node.children ?? [];

function selector(text) {
  // A small, explicit stylesheet subset: simple compound selectors with
  // ordinary specificity. Fail for other selectors that change AX layout,
  // rather than silently guessing the computed display.
  const m = /^([a-z][\w-]*|\*)?((?:[.#][\w-]+)*)$/i.exec(text.trim());
  if (!m || !(m[1] || m[2])) throw Error(`Unsupported AX display selector: ${text.trim()}`);
  const checks = [...m[2].matchAll(/([.#])([\w-]+)/g)];
  const idCount = checks.filter(c => c[1] === '#').length;
  const clsCount = checks.length - idCount;
  const tag = m[1] && m[1] !== '*' ? m[1].toLowerCase() : '';
  return {
    weight: [idCount, clsCount, Number(!!tag)],
    test: node => (!tag || node.tag === tag) && checks.every(([, kind, token]) => kind === '#'
      ? node.props.id === token : String(node.props.class ?? '').split(/\s+/).includes(token)),
  };
}

const namesMatter = /(?:^|[;{])\s*(?:display|visibility)\s*:/i;

export function axLayoutRules(css) {
  const rules = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0, from = 0, open = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{' && depth++ === 0) open = i;
    if (css[i] !== '}' || --depth !== 0) continue;
    const head = css.slice(from, open).trim();
    const body = css.slice(open + 1, i);
    from = i + 1;
    if (!namesMatter.test(body)) continue;
    if (head.startsWith('@') || body.includes('{')) throw Error(`Unsupported conditional AX display rule: ${head}`);
    for (const s of head.split(',')) {
      const {test, weight} = selector(s);
      for (const [, property, raw] of body.matchAll(/(?:^|;)\s*(display|visibility)\s*:\s*([^;]+)(?=;|$)/gi)) {
        const important = /!\s*important\s*$/i.test(raw);
        const value = raw.replace(/!\s*important\s*$/i, '').trim().toLowerCase();
        rules.push({test, property: property.toLowerCase(), value, weight: [Number(important), ...weight]});
      }
    }
  }
  return rules;
}

function atLeast(a, b) {
  if (!b) return true;
  const difference = a.map((v, i) => v - b[i]).find(n => n !== 0);
  return difference === undefined || difference > 0;
}

export function axNameReader(root, rules) {
  const labels = [];
  function collect(node) {
    if (node.tag === 'label') labels.push(node);
    for (const child of children(node)) collect(child);
  }
  collect(root);

  const cache = new WeakMap();
  function layout(node) {
    if (!cache.has(node)) {
      const properties = {};
      for (const rule of rules) if (rule.test(node) && atLeast(rule.weight, properties[rule.property]?.weight)) {
        properties[rule.property] = rule;
      }
      const display = properties.display?.value ?? (blockTags.has(node.tag) ? 'block' : 'inline');
      const visibility = properties.visibility?.value;
      cache.set(node, {display, hidden: display === 'none' || visibility === 'hidden' ||
        visibility === 'collapse' || !!node.props.hidden || String(node.props['aria-hidden']) === 'true'});
    }
    return cache.get(node);
  }

  function contents(node, container = '') {
    if (node.kind === 'text') return node.text;
    const {display, hidden} = layout(node);
    if (hidden || node.tag === 'input' || node.tag === 'textarea') return '';
    if (node.tag === 'br') return ' ';
    const block = (display !== 'inline' && display !== 'inline flow' && display !== 'contents') ||
      (display !== 'contents' && /(?:^|[- ])(?:flex|grid)$/.test(container));
    const text = children(node).map(child => contents(child, display)).join('');
    return block ? ` ${text} ` : text;
  }

  return node => {
    const explicit = space(node.props['aria-label']);
    if (contentText(explicit)) return explicit;
    const id = node.props.id;
    const associated = labels.filter(label => (id && label.props.for === id) ||
      (!label.props.for && [...ancestors(node)].includes(label)));
    const linked = contentText(associated.map(n => contents(n)).join(' '));
    if (linked) return linked;
    if (node.tag === 'button') {
      const text = contentText(contents(node));
      if (text) return text;
    }
    const title = space(node.props.title);
    if (contentText(title)) return title;
    return node.tag === 'input' || node.tag === 'textarea' ? space(node.props.placeholder) : '';
  };
}

function* ancestors(node) {
  for (let at = node.parent; at; at = at.parent) yield at;
}
