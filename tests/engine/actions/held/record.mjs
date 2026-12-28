// Record the same RX files fed to the native generator, using the pinned
// compiler, Solid DOM runtime and real Chromium events.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {assertSolidRuntime} from '../../../../frontend/solid-runtime.mjs';
import {webViews} from '../../../../frontend/web-views.mjs';
import {loadModules, checkModules, compileModules} from '../../../../frontend/tsx/rx/compiler.ts';

const here = import.meta.dirname;
const deps = resolve(here, '../../../../examples/notes');
const require = createRequire(join(deps, 'package.json'));
const {build} = require('esbuild');
const {transform} = require('@solidjs/compiler');
const {chromium} = require('playwright');
const ref = resolve(here, '../../../../frontend/upstream/ref');

export const scenarios = {
  'copies': ['Book A', 'Book D', 'Book B', 'Book C', 'Swap', [3], [2], [4], [1]],
  'same-path': ['One', 'Two', [1], [2]],
  'same-write': ['One', 'Two', [1], [2]],
  'signed': ['Hold', 'Plain', 'Record', [1]],
  'equal': ['Check', 'Charge', [1], 'Verify', 'Fill', [2], 'Revert', 'Raise', [3]],
  'mixed-text': ['Flip', 'Flip'],
  'overlap-order': ['Tax first', 'Price first',
    'Quote', 'Tax first', [1], 'Quote', 'Price first', 'Price first', [2],
    'Assess', 'Tax first', [3], 'Assess', 'Price first', 'Tax first', [4],
    'Quote', 'Assess', [5], [6], 'Quote', 'Assess', 'Tax first', [8], [7],
    'Assess', 'Quote', [10], [9], 'Assess', 'Quote', 'Price first', [11], [12],
    'Quote', 'Assess', [14], [13], 'Quote', 'Assess', 'Price first', [15], [16],
    'Assess', 'Quote', [17], [18], 'Assess', 'Quote', 'Tax first', [20], [19]],
  'rates': ['Switch', 'City', 'City', 'City', 'Town', 'City', [1]],
  'rates-update': ['Switch', 'City', 'City', 'City', 'Town', 'City', [1], 'Switch', 'Town', 'Town', [2]],
  'merge': ['East', 'West', 'WE', [1], [2], 'West', 'East', 'EW', [4], [3], 'EW', 'WE'],
  'landing': ['Reserve', [1], 'Reserve', 'Price first', [2]],
  'turns': ['Reserve', 'Tax first', [1], 'Tax first', 'Reserve', 'Price first', [2], 'Price first'],
  'duplicate': ['Insert', 'Relocate', [1], 'Append', [2]],
  'shipment/app': [[1], 'Next', [2]],
  'rearm': [[1], 'Mark', 'Next', [2], 'Skip', [3], 'Next', 'Next', [4], [5]],
  'rearm-wait': [[1], 'Mark', 'Next', 'Rearm', [2]],
  'outside': [[1], 'Mark', 'Next', [2]],
  'birth': ['Open', 'Rename', [1]],
  'row-birth': ['Insert', 'Relocate', [1], 'Append', [2], 'Walk in'],
  'caught-error': ['Send invalid ticket', [1, 'Ticket refused', false],
    'Send valid ticket', [2], 'Send valid ticket', [3, 'Offline', true]],
  'joined-waits': ['Order east', 'Order west', 'Apply both fees', [1], [2]],
  'latest-effect': ['Reserve', [1, 'Full', true], 'Reserve', [2]],
  'latest-derived': ['Reserve seats', 'Remember quote', [1], [2], 'Preview seats', [3]],
  'held-list-move': ['Mark first bin', 'Shift bins', [1], [2]],
  'latest-handler': ['Stage new price', 'Copy price', 'Copy total', 'Request receipt', [1], [2]],
};

export async function record(name) {
  const set = loadModules(join(here, `${name}.rx`), file => {
    try { return readFileSync(file, 'utf8'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  });
  const {diags} = checkModules(set);
  assert.deepEqual(diags, []);
  const {files, entry} = compileModules(webViews(set));
  const modules = new Map([...files].map(([file, code]) => [file, transform(code, {
    filename: file.replace(/\.mjs$/, '.jsx'), generate: 'dom', moduleName: '@solidjs/web',
  }).code]));
  modules.set('browser.mjs', `
    import {createApp, flush} from ${JSON.stringify(join(ref, 'compile/rt-web.ts'))};
    import main from "./${entry}";
    const pending = new Map();
    let serial = 0;
    function wait(method, ticket) {
      const job = Promise.withResolvers();
      pending.set(++serial, {...job, ticket, method});
      return job.promise;
    }
    const app = createApp({root: document.getElementById("root"), api: {
      settle: ticket => wait('settle', ticket),
      quote: page => wait('quote', page * 10),
      shipment: page => wait('shipment', page === 1 ? [{id:1,label:'oak'}, {id:2,label:'fir'}]
        : [{id:2,label:'pine'}, {id:1,label:'ash'}]),
    }});
    app.mount(main(app));
    window.test = {flush, pending, reply(id, message) {
      const job = pending.get(id);
      if (!job) throw Error("Unknown request: " + id);
      pending.delete(id);
      if (message !== undefined) job.reject(Error(message));
      else job.resolve(job.ticket);
    }, error: () => app.asyncError?.stack};
  `);
  const {outputFiles, metafile} = await build({
    metafile: true,
    stdin: {contents: 'import "rx:browser.mjs";', resolveDir: deps},
    bundle: true, write: false, platform: 'browser',
    plugins: [{
      name: 'rx-modules',
      setup(build) {
        build.onResolve({filter: /^(solid-js|@solidjs\/(signals|web))$/}, args =>
          args.resolveDir !== deps ? build.resolve(args.path, {kind: args.kind, resolveDir: deps}) : undefined);
        build.onResolve({filter: /^rx:/}, ({path}) => ({path: path.slice(3), namespace: 'rx'}));
        build.onResolve({filter: /^\.\//, namespace: 'rx'}, ({path}) =>
          modules.has(path.slice(2)) ? {path: path.slice(2), namespace: 'rx'} : undefined);
        build.onLoad({filter: /.*/, namespace: 'rx'}, ({path}) =>
          ({contents: modules.get(path), resolveDir: deps, loader: 'js'}));
      },
    }],
  });
  assertSolidRuntime(Object.keys(metafile.inputs), '@solidjs/web');
  for (const name of ['solid-js', '@solidjs/signals', '@solidjs/web']) {
    const pkg = JSON.parse(readFileSync(join(deps, 'node_modules', name, 'package.json')));
    assert.equal(pkg.version, '2.0.6');
  }

  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack));
    await page.setContent('<div id="root"></div>');
    await page.addScriptTag({content: outputFiles[0].text});
    const events = [{kind: 'mount'}], frames = [];
    const snapshot = () => page.evaluate(async () => {
      for (let i = 0; i < 2; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        test.flush();
      }
      return {
        nativeLeaves: [...document.querySelectorAll('main > :is(button, p), main form button')].map(el => el.textContent),
        buttons: [...document.querySelectorAll('button')].map(b => ({text: b.textContent, disabled: b.disabled})),
        inputs: [],
        pending: [...test.pending.keys()].map(request => ({request, method: test.pending.get(request).method})),
        error: test.error(),
      };
    });
    async function observe() {
      const {error, ...frame} = await snapshot();
      assert.deepEqual(errors, []);
      assert.equal(error, undefined);
      frames.push(frame);
    }
    await observe();
    for (const step of scenarios[name]) {
      if (typeof step === 'string') {
        const button = frames.at(-1).buttons.findIndex(b => b.text === step);
        assert.notEqual(button, -1, step);
        await page.getByRole('button', {name: step, exact: true}).click({timeout: 2500});
        events.push({kind: 'click', button});
      } else {
        const [request, message, transport] = step;
        await page.evaluate(([id, msg]) => test.reply(id, msg ?? undefined), [request, message]);
        events.push({kind: 'reply', request, ok: message === undefined,
          ...(message === undefined ? {} : {transport, error: {message}})});
      }
      await observe();
    }
    assert.deepEqual(frames.at(-1).pending, [], 'unreleased host requests');
    return {events, frames};
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const name = process.argv[2];
  assert.ok(Object.hasOwn(scenarios, name), `choose ${Object.keys(scenarios).join(', ')}`);
  console.log(JSON.stringify(await record(name), null, 2));
}
