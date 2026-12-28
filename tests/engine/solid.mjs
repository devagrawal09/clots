import { assertSolidRuntime } from "../../frontend/solid-runtime.mjs";
import { webViews } from "../../frontend/web-views.mjs";
// Run the very same RX source through the pinned upstream compiler and its
// universal string-tree renderer. No DOM or reimplementation of RX semantics.
import { readFileSync, realpathSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const ref = new URL("../../frontend/upstream/ref/", import.meta.url);
const localDeps = new URL("./node_modules/", import.meta.url).href;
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

function textContent(node) {
  return node.kind === "text" ? node.text : node.children.map(textContent).join("");
}

function visible(node, leaves, buttons) {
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
  const isInline = c => c.kind === 'text' || (/^(?:a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|i|ins|kbd|mark|q|rp|rt|ruby|s|samp|small|span|strong|sub|sup|time|u|var|wbr)$/.test(c.tag) && c.children.every(isInline));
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

export async function compileSolid(file) {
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
  const compiled = compileModules(webViews(modules));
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
      export function createElement(tag, props) {
        const node = element(tag);
        for (const [name, value] of Object.entries(props ?? {})) setProp(node, name, value);
        return node;
      }
    `);
    const rendererImport = ` from ${JSON.stringify(STRING_RENDERER)};`;
    await Promise.all([...views].map(([name, js]) => writeFile(
      join(dir, name), js.replaceAll(rendererImport, ' from "./renderer.mjs";'),
    )));
    const { default: main } = await import(pathToFileURL(join(dir, compiled.entry)).href);
    return {
      mount(options) {
        resetErrorHalt();
        const app = createApp(options);
        const dispose = app.mount(main(app));
        return {
          root: app.root,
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
      const { onClick, disabled } = buttons[index].props;
      if (!disabled) onClick?.();
      buttons = snapshot();
    }
    return frames;
  } finally {
    app.close();
  }
}
