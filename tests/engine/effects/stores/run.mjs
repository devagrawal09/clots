// CHROMIUM=/path/to/chrome-headless-shell node --conditions=browser tests/engine/effects/stores/run.mjs
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {assertStores, reference} from './expect.mjs';

const here = import.meta.dirname;
const root = resolve(here, '../../../..');
const notes = join(root, 'examples/notes');
const engine = join(root, 'tests/engine');
const from = path => import(pathToFileURL(path).href);
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const text = path => readFile(path, 'utf8');
const pin = 'fdbcad921c6bc1cae59cbebe9905eeabc480e88f';
const main = '00d07749677398fa3ca0178d0d86c01c08e9c033';
const mainFiles = {
  'rt-web.ts': '2dc576c12196539940d8ba525e9caa9e297e6f745aac26cd44edc74e231edebc',
  'rt.ts': 'e11f0911dae64f03979c565c406328efa5dd8e2b83cb20ae6348973603fa6a39',
  'prims-solid.ts': '2fab34d87264feb4ccbcbb7aad020202499436c1fe742bfa6149559463e715da',
  'holds.ts': 'ae08310a86d302fd041eb419df28dae391a66272a0bd0a0aa51e2ef26566b812',
};

function observe(source, target, replacement) {
  assert.equal(source.split(target).length, 2, `expected exactly one insertion site: ${target}`);
  return source.replace(target, replacement);
}

async function inStage(mainRef, use) {
  const stage = await mkdtemp(join(tmpdir(), 'clots-store-effects-'));
  const app = join(stage, 'examples/fixture');
  const tests = join(stage, 'tests/engine');
  try {
    await Promise.all([mkdir(app, {recursive: true}), mkdir(tests, {recursive: true})]);
    let web = observe(await text(join(notes, 'web.mjs')), 'host, flush, error:',
      'host, flush, log: () => app.log.slice(), error:');
    let universal = observe(await text(join(engine, 'solid.mjs')), 'root: app.root, takeFocus,',
      'root: app.root, takeFocus, log: () => app.log.slice(),');
    if (mainRef) {
      // Isolate the runtime change: both variants compile the RX and JSX
      // with the original builders and the same installed Solid packages.
      web = observe(web, 'join(ref, "compile/rt-web.ts")', JSON.stringify(join(mainRef, 'compile/rt-web.ts')));
      universal = observe(universal, 'new URL("compile/rt.ts", ref).href',
        JSON.stringify(pathToFileURL(join(mainRef, 'compile/rt.ts')).href));
      universal = observe(universal, 'context.parentURL?.startsWith(upstream) ||',
        `context.parentURL?.startsWith(upstream) || context.parentURL?.startsWith(${JSON.stringify(pathToFileURL(`${mainRef}/`).href)}) ||`);
    }
    await Promise.all([
      symlink(join(root, 'frontend'), join(stage, 'frontend')),
      symlink(join(notes, 'node_modules'), join(app, 'node_modules')),
      symlink(join(engine, 'node_modules'), join(tests, 'node_modules')),
      writeFile(join(app, 'web.mjs'), web),
      writeFile(join(tests, 'solid.mjs'), universal),
      writeFile(join(app, 'style.css'), ''),
      writeFile(join(app, 'host.mjs'), 'export const memoryHost = () => ({api: {}});'),
    ]);
    // Only the staged mount harnesses are instrumented. No change to either
    // compiler, the loaded runtimes, the Solid packages, or the checkout.
    const {serveNotes} = await from(join(app, 'web.mjs'));
    const {compileSolid} = await from(join(tests, 'solid.mjs'));
    const file = join(app, 'app.rx');
    return await use({file, serveNotes: () => serveNotes(join(root, 'frontend/upstream/ref')), compileSolid});
  } finally {
    await rm(stage, {recursive: true, force: true});
  }
}

async function chromiumFrames(browser, serve, events) {
  const server = await serve();
  try {
    const page = await browser.newPage({viewport: {width: 900, height: 720}});
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.goto(`${server.url}/?test`);
      await page.waitForFunction(() => window.notesTest);
      const frames = [];
      for (const e of events) {
        if (e.kind === 'click') await page.locator('main button').nth(e.button).click();
        else assert.equal(e.kind, 'mount');
        const snapshot = () => page.evaluate(async () => {
          await new Promise(resolve => requestAnimationFrame(resolve));
          window.notesTest.flush();
          return {
            error: window.notesTest.error() ?? null,
            buttons: [...document.querySelectorAll('main button')].map(n => n.textContent),
            outputs: Object.fromEntries([...document.querySelectorAll('main p[id]')].map(n => [n.id, n.textContent])),
            nativeLeaves: [...document.querySelectorAll('main button, main p[id]')].map(n => n.textContent).filter(t => t.trim()),
            log: window.notesTest.log(),
          };
        });
        const a = await snapshot(), b = await snapshot();
        assert.deepEqual(b, a, `unstable browser frame ${JSON.stringify(e)}`);
        const {error, ...frame} = b;
        assert.equal(error, null);
        assert.deepEqual(errors, []);
        frames.push(frame);
      }
      return frames;
    } finally {
      await page.close();
    }
  } finally {
    await server.close();
  }
}

function list(node, fn) {
  fn(node);
  for (const c of node.children ?? []) list(c, fn);
}
const contents = node => node.kind === 'text' ? node.text : node.children.map(contents).join('');
async function universalFrames(compile, file, events) {
  const compiled = await compile(file);
  const app = compiled.mount();
  try {
    const frames = [];
    let buttons;
    for (const e of events) {
      if (e.kind === 'click') {
        assert.equal(typeof buttons[e.button]?.props.onClick, 'function');
        buttons[e.button].props.onClick();
      } else assert.equal(e.kind, 'mount');
      app.flush();
      buttons = [];
      const outputs = {};
      const nativeLeaves = [];
      list(app.root, node => {
        if (node.tag === 'button') buttons.push(node);
        if (node.tag === 'p' && node.props.id) outputs[node.props.id] = contents(node);
        if (node.tag === 'button' || (node.tag === 'p' && node.props.id)) {
          const value = contents(node);
          if (value.trim()) nativeLeaves.push(value);
        }
      });
      frames.push({buttons: buttons.map(contents), outputs, nativeLeaves, log: app.log()});
    }
    return frames;
  } finally {
    app.close();
  }
}

const visible = frames => frames.map(({log, ...frame}) => frame);

export async function captureStores({mainRef} = {}) {
  assert.equal((await json(join(root, 'frontend/pins.json'))).reactivescript.commit, pin);
  if (mainRef) {
    mainRef = await realpath(mainRef);
    for (const [file, expected] of Object.entries(mainFiles)) {
      const actual = createHash('sha256').update(await readFile(join(mainRef, 'compile', file))).digest('hex');
      assert.equal(actual, expected, `${file}: expected unmodified RX main ${main}`);
    }
  }
  const {chromium} = await from(join(notes, 'node_modules/playwright/index.mjs'));
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const capture = ref => inStage(ref, async ({file, serveNotes, compileSolid}) => {
      const suites = [];
      const scripts = await json(join(here, 'events.json'));
      for (const [name, events] of Object.entries(scripts)) {
        const source = await text(join(here, `${name}.rx`));
        await writeFile(file, source);
        const plain = await chromiumFrames(browser, serveNotes, events);
        const plainUniversal = await universalFrames(compileSolid, file, events);
        assert.ok(plain.every(f => f.log.length === 0) && plainUniversal.every(f => f.log.length === 0));
        const logged = source.replace(/^(\s*)\/\/ oracle-log: (log\(.+)$/gm, '$1$2');
        assert.notEqual(logged, source, `${name}: no RX diagnostic log sites`);
        await writeFile(file, logged);
        const chromium = await chromiumFrames(browser, serveNotes, events);
        const universal = await universalFrames(compileSolid, file, events);
        assert.deepEqual(visible(chromium), visible(plain), `${name}: independent log changed Chromium behavior`);
        assert.deepEqual(visible(universal), visible(plainUniversal), `${name}: independent log changed universal behavior`);
        const differences = chromium.flatMap((frame, step) => {
          const channels = Object.keys(frame).filter(key =>
            !isDeepStrictEqual(frame[key], universal[step][key]));
          return channels.length ? [{step, channels}] : [];
        });
        suites.push({name, nativeCompatible: name !== 'drafts', events, chromium, universal, differences});
      }
      return suites;
    });
    const runs = [{variant: 'pin', runtime: pin, suites: await capture()}];
    if (mainRef) runs.push({variant: 'main', runtime: main, suites: await capture(mainRef)});
    return {version: 1, compiler: pin, chromium: browser.version(), solid: '2.0.6',
      nativeReference: mainRef ? {variant: 'main', renderer: 'chromium'} : null, runs};
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const args = process.argv.slice(2);
  assert.ok(args.length === 0 || (args.length === 2 && args[0] === '--main-ref'),
    'usage: run.mjs [--main-ref PATH/TO/reactivescript-main/ref]');
  const trace = await captureStores({mainRef: args[1]});
  assertStores(trace);
  if (args[1]) assert.deepEqual(reference(trace), await json(join(here, 'reference.json')));
  console.log(JSON.stringify(trace, null, 2));
}
