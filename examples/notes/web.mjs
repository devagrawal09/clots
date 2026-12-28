import { assertSolidRuntime } from "../../frontend/solid-runtime.mjs";
import { webViews } from "../../frontend/web-views.mjs";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { transform } from "@solidjs/compiler";

const here = import.meta.dirname;
const repo = resolve(here, "../..");

export async function serveNotes(ref = process.env.RX_REF ?? join(repo, "frontend/upstream/ref")) {
  const rx = file => import(pathToFileURL(join(ref, file)));
  const [{ loadModules }, { checkModules }, { compileModules }] = await Promise.all([
    rx("src/modules.ts"), rx("src/check.ts"), rx("compile/emit.ts"),
  ]);
  const entryFile = join(here, "app.rx");
  const set = loadModules(entryFile, file => {
    if (!existsSync(file)) return;
    const source = readFileSync(file, "utf8");
    // The version comparison changes this one keyword, never the checked-in source.
    return process.env.RX_MAIN === "1" && file === entryFile
      ? source.replace("optimistic guesses :=", "guess guesses :=")
      : source;
  });
  const { diags } = checkModules(set);
  if (diags.length) throw Error(diags.map(d => `${d.file}:${d.line} ${d.code}: ${d.msg}`).join("\n"));
  const { files, entry } = compileModules(webViews(set));
  const modules = new Map([...files].map(([name, code]) => [name, transform(code, {
    filename: name.replace(/\.mjs$/, ".jsx"), generate: "dom", moduleName: "@solidjs/web",
  }).code]));
  modules.set("browser.mjs", `
    import { createApp, flush } from ${JSON.stringify(join(ref, "compile/rt-web.ts"))};
    import { memoryHost } from "./host.mjs";
    import main from "./${entry}";

    const host = memoryHost({ automatic: !new URLSearchParams(location.search).has("test") });
    const app = createApp({ root: document.getElementById("root"), api: host.api });
    app.mount(main(app));
    if (new URLSearchParams(location.search).has("test")) {
      window.notesTest = { host, flush, error: () => app.asyncError?.stack };
    }
  `);

  const { outputFiles, metafile } = await build({
    metafile: true,
    stdin: { contents: 'import "rx:browser.mjs";', resolveDir: here },
    bundle: true, write: false, platform: "browser",
    nodePaths: [join(here, "node_modules")],
    plugins: [{
      name: "rx-modules",
      setup(build) {
        // The compiler checkout may have its own dependencies for checking.
        // Route the runtime's imports through the app too, so mounting and
        // delegated events use the same Solid instance and event registry.
        build.onResolve({ filter: /^(solid-js|@solidjs\/(signals|web))$/ }, args => {
          if (args.resolveDir === here) return;
          return build.resolve(args.path, { kind: args.kind, resolveDir: here });
        });
        build.onResolve({ filter: /^rx:/ }, ({ path }) => ({ path: path.slice(3), namespace: "rx" }));
        build.onResolve({ filter: /^\.\//, namespace: "rx" }, ({ path }) =>
          modules.has(path.slice(2)) ? { path: path.slice(2), namespace: "rx" } : undefined);
        build.onLoad({ filter: /.*/, namespace: "rx" }, ({ path }) =>
          ({ contents: modules.get(path), resolveDir: here, loader: "js" }));
      },
    }],
  });
  assertSolidRuntime(Object.keys(metafile.inputs), "@solidjs/web");
  const pages = new Map([
    ["/", ["text/html; charset=utf-8", `<!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Notebook</title><link rel="stylesheet" href="/style.css">
      <div id="root"></div><script type="module" src="/app.js"></script></html>`]],
    ["/app.js", ["text/javascript", outputFiles[0].contents]],
    ["/style.css", ["text/css", readFileSync(join(here, "style.css"))]],
  ]);
  const server = createServer((request, response) => {
    const page = pages.get(new URL(request.url, "http://localhost").pathname);
    if (page) response.writeHead(200, { "Content-Type": page[0] }).end(page[1]);
    else response.writeHead(404).end();
  });
  await new Promise((ready, bad) => server.once("error", bad).listen(0, "127.0.0.1", ready));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

if (process.argv[1] === import.meta.filename) console.log((await serveNotes()).url);
