// CHROMIUM=/path/to/chrome-headless-shell node --conditions=browser \
//   tests/engine/chromium-ax.mjs [notes-dir] [ax-fixture-dir] > ax.json
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFile, cp, mkdir, mkdtemp, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {controlsOracle, notesOracles} from './notes.mjs';

const notesDefault = resolve(import.meta.dirname, '../../examples/notes');
const fixtureDefault = join(import.meta.dirname, 'ax-cases');
const buttonSelector = 'main button';
const inputSelector = 'main input, main textarea';
const from = file => import(pathToFileURL(file).href);

export async function chromiumControls(cdp) {
  const {root} = await cdp.send('DOM.getDocument', {depth: 0});
  const [buttons, inputs, {nodes}] = await Promise.all([
    cdp.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector: buttonSelector}),
    cdp.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector: inputSelector}),
    cdp.send('Accessibility.getFullAXTree'),
  ]);
  const byDomNode = new Map(nodes.filter(n => !n.ignored && n.backendDOMNodeId !== undefined)
    .map(n => [n.backendDOMNodeId, n]));
  const readControls = ids => Promise.all(ids.map(async nodeId => {
    const {node} = await cdp.send('DOM.describeNode', {nodeId});
    const ax = byDomNode.get(node.backendNodeId);
    assert.ok(ax, `${node.localName} missing from Chromium's AX tree`);
    return {role: ax.role.value, accessibleName: ax.name?.value ?? ''};
  }));
  return {buttons: await readControls(buttons.nodeIds), inputs: await readControls(inputs.nodeIds)};
}

async function settle(page) {
  await page.evaluate(async () => {
    for (let i = 0; i < 2; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      window.notesTest.flush();
    }
  });
}

async function act(page, event) {
  const button = page.locator(buttonSelector);
  const input = page.locator(inputSelector);
  switch (event.kind) {
    case 'mount': return;
    case 'label': return page.locator('main label').nth(event.label).click({position:{x:4,y:4}});
    case 'click': return button.nth(event.button).click();
    case 'input': return input.nth(event.input).fill(event.value);
    case 'change': return input.nth(event.input).setChecked(event.checked);
    case 'key': return (event.target.kind === 'button' ? button : input)
      .nth(event.target.index).press(event.key);
    case 'reply': return page.evaluate(({request, ok}) => window.notesTest.host.reply(request, ok), {...event,ok:event.accept ?? event.ok});
    default: throw Error(`Unsupported AX replay event: ${event.kind}`);
  }
}

function expected(frame) {
  return {
    buttons: frame.buttons.map(({accessibleName}) => ({role: 'button', accessibleName})),
    inputs: frame.inputs.map(({type, accessibleName}) =>
      ({role: type === 'checkbox' ? 'checkbox' : 'textbox', accessibleName})),
  };
}

export async function compareBrowserAX(browser, url, suite, label) {
  const page = await browser.newPage({viewport: {width: 900, height: 600}, colorScheme: 'light'});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  try {
    await page.goto(`${url}/?test`);
    await page.waitForFunction(() => window.notesTest);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Accessibility.enable');
    const frames = [];
    const identity = await page.evaluateHandle(() => {
      const ids = new WeakMap();
      let serial = 0;
      return node => {
        if (!ids.has(node)) ids.set(node, ++serial);
        return ids.get(node);
      };
    });
    for (const [index, event] of suite.events.entries()) {
      try {
        await act(page, event);
        await settle(page);
        for (const request of event.after ?? []) {
          await act(page,{kind:'reply',request,ok:true});
          await settle(page);
        }
        const frame = await chromiumControls(cdp);
        const {pending, error} = await page.evaluate(() =>
          ({pending: window.notesTest.host.pending(), error: window.notesTest.error()}));
        assert.equal(error, undefined);
        assert.deepEqual(errors, []);
        const want = suite.frames[index];
        assert.deepEqual(pending, want.pending.map(r => [r.request, r.type, ...r.args]), 'pending host requests');
        assert.deepEqual(frame, expected(want), 'Chromium AX vs Solid');
        const controls = await page.evaluate(({identity, buttonSelector, inputSelector}) =>
          [...document.querySelectorAll(buttonSelector), ...document.querySelectorAll(inputSelector)].map(identity),
          {identity, buttonSelector, inputSelector});
        assert.deepEqual(controls, want.nodes, 'Chromium control identity vs Solid');
        if (event.kind === 'label' || event.kind === 'input' || event.kind === 'change') {
          const obs = await page.locator(inputSelector).evaluateAll(fields => ({
            focus: fields.indexOf(document.activeElement),
            values: fields.map(el => el.type === 'checkbox' ? el.checked : el.value),
          }));
          assert.deepEqual(obs.values,want.inputs.map(el => el.type === 'checkbox' ? el.checked : el.value));
          assert.equal(obs.focus,want.focus?.kind === 'input' ? want.focus.index : -1);
        }
        frames.push(frame);
      } catch (cause) {
        throw Error(`${label} ${suite.milestone} AX frame ${index}: ${JSON.stringify(event)}`, {cause});
      }
    }
    return {label, milestone: suite.milestone, frames};
  } finally {
    await page.close();
  }
}

// Exercise the exact Notes browser builder for the small fixture too. Stage
// the fixture with that entry point; reuse the compiler and pinned packages.
async function withFixture(notesDir, fixtureDir, use) {
  const stage = await mkdtemp(join(tmpdir(), 'clots-ax-'));
  let server;
  try {
    const app = join(stage, 'examples', 'fixture');
    await mkdir(app, {recursive: true});
    await cp(fixtureDir, app, {recursive: true, filter: file => basename(file) !== 'node_modules'});
    await Promise.all([
      symlink(resolve(notesDir, '../../frontend'), join(stage, 'frontend')),
      symlink(join(notesDir, 'node_modules'), join(app, 'node_modules')),
      copyFile(join(notesDir, 'web.mjs'), join(app, 'web.mjs')),
    ]);
    const {serveNotes} = await from(join(app, 'web.mjs'));
    server = await serveNotes(join(stage, 'frontend/upstream/ref'));
    return await use(server.url);
  } finally {
    server?.close();
    await rm(stage, {recursive: true, force: true});
  }
}

async function semanticsOracle(browser, notesDir) {
  const dir = join(import.meta.dirname, 'ax-semantics');
  const axNames = ['Toggle details', 'Manual selection', 'Private description', 'Preview quote', 'Decorative copy',
    'Schedule', 'Preferences', 'Accept terms', 'Connection lost', 'Changes saved', 'Billing area', 'Folders', 'Open folders'];
  const role = new Map([['group', 0], ['heading', 5], ['StaticText', 6], ['button', 7], ['radio', 12]]);
  const landmark = new Map([['Billing area', 'region'], ['Folders', 'navigation'], ['Open folders', 'navigation']]);
  return withFixture(notesDir, dir, async url => {
    const page = await browser.newPage();
    try {
      await page.goto(`${url}/?test`);
      await page.waitForFunction(() => window.notesTest);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Accessibility.enable');
      const events = [{kind: 'mount'}, ...[0, 0, 2, 0, 0].map(button => ({kind: 'click', button}))];
      const frames = [];
      for (const event of events) {
        await act(page, event);
        await settle(page);
        const {nodes} = await cdp.send('Accessibility.getFullAXTree');
        const domRoot = (await cdp.send('DOM.getDocument', {depth: 0})).root;
        const exposed = new Map(nodes.filter(n => !n.ignored).map(n => [n.backendDOMNodeId, n]));
        const controlAX = async selector => {
          const controls = await cdp.send('DOM.querySelectorAll', {nodeId: domRoot.nodeId, selector});
          return Promise.all(controls.nodeIds.map(async nodeId =>
            exposed.get((await cdp.send('DOM.describeNode', {nodeId})).node.backendNodeId)));
        };
        const [buttonAX, inputAX] = await Promise.all([controlAX(buttonSelector), controlAX(inputSelector)]);
        const axControls = [...buttonAX, ...inputAX].map(Boolean);
        const axFieldNames = inputAX.map(n => n?.name?.value ?? '');
        const described = nodes.filter(n => !n.ignored && n.role.value !== 'InlineTextBox' && axNames.includes(n.name?.value));
        const projections = [];
        const axNodes = described.filter(n => n.role.value !== 'StaticText' ||
          !described.some(other => n.name.value === other.name.value && other.role.value !== 'StaticText'))
          .map(n => {
            const expected = landmark.get(n.name.value);
            if (!expected) return [role.get(n.role.value), n.name.value];
            assert.equal(n.role.value, expected);
            projections.push({name: n.name.value, chromiumRole: n.role.value, nativeRole: 'Group'});
            return [0, n.name.value];
          });
        assert.ok(axNodes.every(([code]) => code !== undefined), 'unexpected Chromium AX role');
        const toggle = described.find(n => n.role.value === 'button' && n.name.value === 'Toggle details');
        const webPressed = String(toggle?.properties.find(p => p.name === 'pressed')?.value.value);
        assert.ok(['true', 'false'].includes(webPressed), 'missing Chromium pressed state');
        const pressed = [{name: 'Toggle details', webPressed, nativeSelected: webPressed === 'true'}];
        const parentOf = (name, kind) => {
          let parent = nodes.find(n => n.nodeId === described.find(n => n.name.value === name && n.role.value === kind)?.parentId);
          while (parent?.ignored) parent = nodes.find(n => n.nodeId === parent.parentId);
          assert.ok(parent, `no Chromium AX parent of ${name}`);
          return parent;
        };
        const group = parentOf('Accept terms', 'button');
        const axParents = [['Accept terms', role.get(group.role.value), group.name?.value ?? '']];
        // Accepted difference: these announce through live regions on the
        // web, but the current native ABI exposes ordinary accessible text.
        for (const [name, expected] of [['Connection lost', 'alert'], ['Changes saved', 'status']]) {
          const chromiumRole = parentOf(name, 'StaticText').role.value;
          assert.equal(chromiumRole, expected);
          projections.push({name, chromiumRole, nativeRole: 'Group', nativeLiveRegion: false});
          axParents.push([name, 0, '']);
        }
        const dom = await page.evaluate(() => ({
          nativeLeaves: [...document.querySelectorAll('main :is(button,p,label)')].map(el => el.textContent),
          buttons: [...document.querySelectorAll('main button')].map(el => ({text: el.textContent, disabled: el.disabled})),
          inputs: [...document.querySelectorAll('main input')].map(el => ({type: el.type, value: el.value, disabled: el.disabled})),
        }));
        frames.push({...dom, axNames, axNodes, axControls, axFieldNames, axParents, projections, pressed, pending: []});
      }
      return {entry: join(dir, 'app.rx'), events, frames, acceptedDifferences: [
        'alert/status: native exposes the visible text under the ordinary role and does not announce a live region',
        'landmarks: native exposes the structural Group and preserves the name, without the web landmark role',
        'aria-pressed: native carries the boolean as selected, not as a pressed or mixed state',
      ]};
    } finally {
      await page.close();
    }
  });
}

async function compareNativeSemantics(entry, suite) {
  const dir = await mkdtemp(join(tmpdir(), 'clots-ax-native-'));
  try {
    const recording = join(dir, 'oracle.json');
    await writeFile(recording, JSON.stringify(suite));
    execFileSync(process.execPath, ['--conditions=browser', join(import.meta.dirname, 'native.mjs'), entry, recording],
      {stdio: ['ignore', process.stderr, process.stderr]});
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
}

export async function compareAccessibility(notesDir = notesDefault, fixtureDir) {
  notesDir = resolve(notesDir);
  const fixtures = fixtureDir ? [resolve(fixtureDir)] : [fixtureDefault,
    join(import.meta.dirname, 'label-cases'), join(import.meta.dirname, 'label-remount')];
  const notes = await notesOracles(notesDir);
  const {chromium} = await from(join(notesDir, 'node_modules/playwright/index.mjs'));
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  let server;
  try {
    const {serveNotes} = await from(join(notesDir, 'web.mjs'));
    server = await serveNotes();
    const suites = [];
    for (const suite of notes.suites) suites.push(await compareBrowserAX(browser, server.url, suite, 'Notes'));
    for (const dir of fixtures) {
      const fixture = await controlsOracle(dir);
      suites.push(await withFixture(notesDir, dir, url =>
        compareBrowserAX(browser, url, fixture.suites[0], basename(dir))));
    }
    if (!fixtureDir) {
      const semantic = await semanticsOracle(browser, notesDir);
      const {entry, ...suite} = semantic;
      await compareNativeSemantics(entry, suite);
      suites.push({label: 'AX semantics', acceptedDifferences: suite.acceptedDifferences,
        frames: suite.frames.map(({axNodes, projections, pressed}) => ({axNodes, projections, pressed}))});
    }
    return {version: 1, chromium: browser.version(), solid: '2.0.6', suites};
  } finally {
    server?.close();
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [notesDir, fixtureDir, ...extra] = process.argv.slice(2);
  assert.ok(!extra.length, 'usage: chromium-ax.mjs [notes-dir] [ax-fixture-dir]');
  if (['--semantics', '--record-semantics'].includes(notesDir)) {
    const {chromium} = await from(join(notesDefault, 'node_modules/playwright/index.mjs'));
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
    try {
      const {entry, ...suite} = await semanticsOracle(browser, notesDefault);
      if (notesDir === '--semantics') await compareNativeSemantics(entry, suite);
      console.log(JSON.stringify(suite, null, 2));
    } finally {
      await browser.close();
    }
  } else console.log(JSON.stringify(await compareAccessibility(notesDir, fixtureDir), null, 2));
}
