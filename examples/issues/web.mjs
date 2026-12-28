import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { transform } from "@solidjs/compiler";
import { assertSolidRuntime } from "../../frontend/solid-runtime.mjs";
import { webViews } from "../../frontend/web-views.mjs";
import { legacyGuesses } from "../../frontend/rx-source.mjs";

const here = import.meta.dirname;
const ref = resolve(here, "../../frontend/upstream/ref");

// Same pinned RX -> Solid pipeline as Notes; either entry mounts on its own page.
export async function serve(folder = here, hosted = true) {
  const rx = file => import(pathToFileURL(join(ref, file)));
  const [{ loadModules }, { checkModules }, { compileModules }] = await Promise.all([
    rx("src/modules.ts"), rx("src/check.ts"), rx("compile/emit.ts"),
  ]);
  const set = loadModules(join(folder, "app.rx"), path => {
    if (!existsSync(path)) return;
    const source = readFileSync(path, "utf8");
    return path.endsWith(".rx") && !path.endsWith(".d.rx") ? legacyGuesses(source) : source;
  });
  const { diags } = checkModules(set);
  if (diags.length) throw Error(diags.map(d => `${d.file}:${d.line} ${d.code}: ${d.msg}`).join("\n"));
  const { files, entry } = compileModules(webViews(set));
  const modules = new Map([...files].map(([name, code]) => [name, transform(code, {
    filename: name.replace(/\.mjs$/, ".jsx"), generate: "dom", moduleName: "@solidjs/web",
  }).code]));
  modules.set("browser.mjs", `
    import { createApp, flush } from ${JSON.stringify(join(ref, "compile/rt-web.ts"))};
    import main from "./${entry}";
    const params = new URLSearchParams(location.search);
    ${hosted ? `
      import { memoryHost } from ${JSON.stringify(join(here, "host.mjs"))};
      const host = memoryHost({ automatic: !params.has("test"), count: Number(params.get("count") ?? 120) });
    ` : `const host = { api: {}, pending: () => [] };`}
    const app = createApp({ root: document.getElementById("app"), api: host.api });
    app.mount(main(app));
    if (params.has("test")) window.testApp = { host, flush, error: () => app.asyncError?.stack };
  `);

  const { outputFiles, metafile } = await build({
    metafile: true,
    stdin: { contents: 'import "rx:browser.mjs";', resolveDir: here },
    bundle: true, write: false, platform: "browser",
    plugins: [{
      name: "rx-modules",
      setup(build) {
        build.onResolve({ filter: /^(solid-js|@solidjs\/(signals|web))$/ }, args =>
          args.resolveDir === here ? undefined : build.resolve(args.path, { kind: args.kind, resolveDir: here }));
        build.onResolve({ filter: /^rx:/ }, ({ path }) => ({ path: path.slice(3), namespace: "rx" }));
        build.onResolve({ filter: /^\.\//, namespace: "rx" }, ({ path }) =>
          modules.has(path.slice(2)) ? { path: path.slice(2), namespace: "rx" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "rx" }, ({ path }) =>
          ({ contents: modules.get(path), resolveDir: here, loader: "js" }));
      },
    }],
  });
  assertSolidRuntime(Object.keys(metafile.inputs), "@solidjs/web");

  const css = join(folder, "style.css");
  const pages = new Map([
    ["/", ["text/html; charset=utf-8", `<!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${hosted ? "Issues" : "List edits"}</title><link rel="stylesheet" href="/style.css">
      <div id="app"></div><script type="module" src="/app.js"></script></html>`]],
    ["/app.js", ["text/javascript", outputFiles[0].contents]],
    ["/style.css", ["text/css", existsSync(css) ? readFileSync(css) : ""]],
  ]);
  const server = createServer((request, response) => {
    const page = pages.get(new URL(request.url, "http://localhost").pathname);
    if (page) response.writeHead(200, { "Content-Type": page[0] }).end(page[1]);
    else response.writeHead(404).end();
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

if (process.argv[1] === import.meta.filename) console.log((await serve()).url);
