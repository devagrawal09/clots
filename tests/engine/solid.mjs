import { elements } from "../../frontend/reader/elements.ts";
import { assertSolidRuntime } from "../../frontend/solid-runtime.mjs";
import { webViews } from "../../frontend/web-views.mjs";
// Run the very same RX source through the pinned upstream compiler and its
// universal string-tree renderer. No DOM or reimplementation of RX semantics.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const ref = new URL("../../frontend/upstream/ref/", import.meta.url);
const localDeps = pathToFileURL(realpathSync(new URL("./node_modules/", import.meta.url)) + sep).href;
// Browser/development exports of the packages locked at Solid 2.0.6.
const solidEntries = new Map([
  ["solid-js", "solid-js/dist/solid.dev.js"],
  ["@solidjs/signals", "@solidjs/signals/dist/dev.js"],
  ["@solidjs/universal", "@solidjs/universal/dist/universal.dev.js"],
]);

async function loadOracle() {
  // Match upstream's --conditions=browser --conditions=development without
  // changing resolution for the caller or installing into the RX snapshot.
  const upstream = pathToFileURL(realpathSync(ref) + sep).href;
  const inputs = new Set();
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (
        solidEntries.has(specifier) &&
        (context.parentURL === import.meta.url ||
          context.parentURL?.startsWith(upstream) ||
          context.parentURL?.startsWith(localDeps))
      ) {
        specifier = new URL(solidEntries.get(specifier), localDeps).href;
      }
      const resolved = nextResolve(specifier, context);
      inputs.add(resolved.url);
      return resolved;
    },
  });
  try {
    const [{ loadModules, checkModules, compileModules, lowerViews, STRING_RENDERER }, { createApp, flush }, signals] =
      await Promise.all([
        import("../../frontend/tsx/rx/compiler.ts"),
        import(new URL("compile/rt.ts", ref).href),
        import("@solidjs/signals"),
        import(new URL("compile/string-renderer.ts", ref).href),
      ]);
    assertSolidRuntime(inputs, "@solidjs/universal");
    return { loadModules, checkModules, compileModules, lowerViews, STRING_RENDERER, createApp, flush, resetErrorHalt: signals.resetErrorHalt };
  } finally {
    hooks.deregister();
  }
}

let oracle;
const probeRow = "clots-probe-row";
const probeStyle = "data-clots-probe-style";

function textContent(node) {
  return node.kind === "text" ? node.text : node.children.map(textContent).join("");
}

export function visible(node, leaves, buttons) {
  if (node.kind === "text") {
    // Universal inserts empty text anchors that are not visible leaves.
    if (node.text !== "") leaves.push(node.text);
    return;
  }
  if (node.tag === "button") {
    if (typeof node.props.onClick === "function") buttons.push(node);
    // A native button exposes one label rather than separate child text nodes.
    const label = textContent(node);
    if (label !== "") leaves.push(label);
    return;
  }
  // Project DOM text runs to the UTF-8 labels exposed by the native UI.
  const prose = node.children.some(c => c.kind === 'text' && c.text !== '');
  const isInline = c => c.kind === 'text' || (elements.get(c.tag)?.kind === 'inline' &&
    !c.props[probeStyle] && c.children.every(isInline));
  let run = '';
  for (const child of node.children) {
    if (child.kind === 'text' || (prose && isInline(child))) run += textContent(child);
    else {
      if (run) leaves.push(run);
      run = '';
      visible(child, leaves, buttons);
    }
  }
  if (run) leaves.push(run);
}

function literal(value) {
  return value && typeof value === 'object'
    ? {k: 'rec', fields: Object.entries(value).map(([key, v]) => ({key, v: literal(v)}))}
    : {k: 'lit', v: value};
}

// Only the differential build gets these decorations. No expression is
// interpreted here: Solid evaluates the authored style and list operations.
function frameProjection(set, palette, markRows) {
  function mark(node) {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(mark);
    const out = Object.fromEntries(Object.entries(node).map(([key, value]) => [key, mark(value)]));
    if (out.k === 'el' && /^[a-z]/.test(out.tag)) {
      out.attrs = out.attrs.map(attr => attr.name === 'style' ? {...attr, name: probeStyle} : attr);
    }
    if (markRows && out.k === 'mfor') out.body = [{k: 'el', tag: probeRow, attrs: [], children: out.body}];
    if (out.k === 'import' && out.from === 'clots') {
      if (out.names.length !== 1 || out.names[0].name !== 'theme') throw Error('unknown clots import in frame probe');
      return {k: 'eq', name: out.names[0].alias, e: literal(palette), line: out.line};
    }
    return out;
  }
  return {...set, programs: new Map([...set.programs].map(([name, program]) => [name, mark(program)]))};
}

export async function compileSolid(file, {palette, markRows = true} = {}) {
  const { loadModules, checkModules, compileModules, lowerViews, STRING_RENDERER, createApp, flush, resetErrorHalt } =
    await (oracle ??= loadOracle());
  const entry = resolve(file);
  const modules = loadModules(entry, path => {
    try {
      return readFileSync(path, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT" || path === entry) throw error;
    }
  });
  const { diags } = checkModules(modules);
  if (diags.length) {
    throw new Error(diags.map(d => `${d.file ?? file}:${d.line}: ${d.code}: ${d.msg}`).join("\n"));
  }
  const compiled = compileModules(palette ? frameProjection(modules, palette, markRows) : webViews(modules));
  const views = lowerViews(compiled.files, "universal");
  const dir = await mkdtemp(join(tmpdir(), "clots-solid-"));
  try {
    // The compiler passes static props (including onClick) to createElement,
    // but the pinned upstream renderer's host only takes the tag. Bridge that
    // ABI through its existing setProp, leaving generated code otherwise intact.
    const renderer = JSON.stringify(pathToFileURL(STRING_RENDERER).href);
    await writeFile(join(dir, "renderer.mjs"), `
      export * from ${renderer};
      import { createElement as element, setProp } from ${renderer};
      const focus = [];
      export const takeFocus = () => focus.splice(0);
      const prototype = {focus() { if (!this.props.disabled) focus.push(this); }};
      export function createElement(tag, props) {
        const node = element(tag);
        if (['button','input','textarea'].includes(tag)) Object.setPrototypeOf(node, prototype);
        for (const [name, value] of Object.entries(props ?? {})) setProp(node, name, value);
        return node;
      }
    `);
    const rendererImport = ` from ${JSON.stringify(STRING_RENDERER)};`;
    await Promise.all([...views].map(([name, js]) => writeFile(
      join(dir, name), js.replaceAll(rendererImport, ' from "./renderer.mjs";'),
    )));
    const {takeFocus} = await import(pathToFileURL(join(dir, 'renderer.mjs')).href);
    const { default: main } = await import(pathToFileURL(join(dir, compiled.entry)).href);
    return {
      mount(options) {
        resetErrorHalt();
        const app = createApp(options);
        const dispose = app.mount(main(app));
        return {
          root: app.root, takeFocus,
          flush() {
            flush();
            if (app.asyncError) throw app.asyncError;
          },
          close() {
            try {
              dispose();
            } finally {
              resetErrorHalt();
            }
          },
        };
      },
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function effectivelyDisabled(node) {
  if (node.props.disabled) return true;
  let child = node;
  for (let p = node.parent; p; child = p, p = p.parent) {
    if (p.tag === 'fieldset' && p.props.disabled && child !== p.children.find(n => n.tag === 'legend')) {
      return true;
    }
  }
  return false;
}

function press(node) {
  if (effectivelyDisabled(node)) return;
  let prevented = false;
  const event = {preventDefault() { prevented = true; }};
  node.props.onClick?.(event);
  if (prevented || (node.props.type ?? 'submit') !== 'submit') return;
  for (let p = node.parent; p; p = p.parent) {
    if (p.tag === 'form') {
      p.props.onSubmit?.(event);
      return;
    }
  }
}

function controls(root) {
  const found = [];
  function walk(node) {
    if (node.tag === 'button' || node.tag === 'input' || node.tag === 'textarea') found.push(node);
    for (const child of node.children ?? []) walk(child);
  }
  walk(root);
  return found;
}

function plainName(node) {
  const explicit = String(node.props['aria-label'] ?? '').replace(/[\t\n\r\f ]+/g, ' ');
  if (explicit.trim()) return explicit;
  if (node.tag === 'button') {
    const name = child => {
      if (child.kind === 'text') return child.text;
      if (child.props.hidden || String(child.props['aria-hidden']) === 'true') return '';
      const text = child.children.map(name).join('');
      return (elements.get(child.tag)?.kind === 'inline' && !child.props[probeStyle]) || child.tag === probeRow
        ? text : ` ${text} `;
    };
    return node.children.map(name).join('').replace(/[\t\n\r\f ]+/g, ' ').replace(/^ | $/g, '');
  }
  return String(node.props.placeholder ?? '');
}

export function solidStyle(node, palette, dark) {
  if (node.props && Object.hasOwn(node.props, probeStyle)) {
    const style = structuredClone(node.props[probeStyle] ?? {});
    if (node.tag === 'button' && style.bg == null) {
      style.bg = {r: 0, g: 0, b: 0, a: 0};
      style.pressedBg ??= style.hoverBg ?? {...palette.text, a: dark ? .065 : .11};
      style.hoverBg ??= {...palette.text, a: dark ? .035 : .06};
    }
    return style;
  }
  if (node.tag === 'hr') return {w: 'fill', h: 1, bg: palette.border};
}

export async function traceFrames(file, clicks, palette, dark) {
  const compiled = await compileSolid(file, {palette});
  // Forms also uses the Chromium-verified full control-name projection.
  const axFile = new URL('./ax-names.mjs', import.meta.url);
  const ax = existsSync(axFile) ? await import(axFile.href) : undefined;
  const css = join(dirname(file), 'style.css');
  const rules = ax?.axLayoutRules(existsSync(css) ? readFileSync(css, 'utf8') : '');
  const app = compiled.mount();
  const rowIds = new WeakMap();
  let nextRow = 1;
  try {
    const frames = [];
    let live;
    function snapshot() {
      app.flush();
      const leaves = [], styles = [], rows = [];
      visible(app.root, leaves, []);
      const name = ax ? ax.axNameReader(app.root, rules) : plainName;
      live = controls(app.root);
      const controlStates = live.map(node => ({
        kind: node.tag === 'button' ? 'button' : node.props.type === 'checkbox' ? 'checkbox' : 'field',
        disabled: effectivelyDisabled(node), name: name(node).toWellFormed(),
        ...(node.tag === 'button' ? {text: textContent(node).toWellFormed()} : node.props.type === 'checkbox'
          ? {checked: !!node.props.checked} : {value: String(node.props.value ?? '').toWellFormed()}),
      }));
      function walk(node, depth) {
        if (node.tag === probeRow) {
          if (!rowIds.has(node)) rowIds.set(node, nextRow++);
          rows.push([depth++, rowIds.get(node)]);
        }
        const style = solidStyle(node, palette, dark);
        if (style) styles.push(style);
        for (const child of node.children ?? []) walk(child, depth);
      }
      walk(app.root, 0);
      frames.push({dark, leaves: leaves.map(s => s.toWellFormed()), controls: controlStates, rows, styles});
    }
    snapshot();
    for (const index of clicks) {
      const button = live.filter(n => n.tag === 'button')[index];
      if (!button) throw new RangeError(`No displayed button at index ${index}`);
      press(button);
      snapshot();
    }
    return frames;
  } finally {
    app.close();
  }
}

export async function trace(file, clicks) {
  const compiled = await compileSolid(file);
  const app = compiled.mount();
  try {
    const frames = [];
    const snapshot = () => {
      app.flush();
      const leaves = [], buttons = [];
      visible(app.root, leaves, buttons);
      frames.push(leaves.map(s => s.toWellFormed()));
      return buttons;
    };
    let buttons = snapshot();
    for (const index of clicks) {
      if (!Number.isInteger(index) || index < 0 || index >= buttons.length) {
        throw new RangeError(`No visible button at index ${index} (${buttons.length} visible)`);
      }
      const button = buttons[index];
      press(button);
      buttons = snapshot();
    }
    return frames;
  } finally {
    app.close();
  }
}
