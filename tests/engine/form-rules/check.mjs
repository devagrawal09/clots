// Record real DOM behavior first, then replay the same steps through the Blood window loop.
// node --conditions=browser tests/engine/form-rules/check.mjs [browser|native] [case]
import assert from 'node:assert/strict';
import {copyFile, cp, mkdir, mkdtemp, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../../../examples/notes/node_modules/playwright/index.mjs';
import {generate} from '../../../scripts/blood.mjs';
import {compareNative} from '../native.mjs';

const root = resolve(import.meta.dirname, '../../..');
const click = button => ({kind:'click', button});
const input = (input, value) => ({kind:'input', input, value});
const change = (input, checked) => ({kind:'change', input, checked});
const enter = index => ({kind:'key', target:{kind:'input', index}, key:'Enter'});
const reply = request => ({kind:'reply', request, ok:true});
const scenarios = {
  'bound-submitter': [click(0), enter(0)],
  'per-instance': [
    input(0,'North draft'), input(1,'South draft'), click(0),
    input(2,'East draft'), input(3,'West draft'), click(1), click(2), click(3),
  ],
  legends: [click(0), click(1), click(0), click(1)],
  'legend-sources': [click(0), click(0), click(1), click(2), click(2)],
  'absent-button-type': [enter(0), click(0), click(1), enter(0)],
  'unadmitted-button-type': [click(0), click(1), click(2)],
  'optional-value': [click(0), click(0)],
  'unadmitted-null-value': [],
  'held-typing': [
    input(0,'abc'), click(0), input(0,'x'), input(0,'xy'), reply(1),
    click(2), input(0,'abc'), click(1), input(0,'x'), input(0,'xy'), reply(2),
    click(2), input(0,'abc'), click(1), input(0,'x'), click(3), input(0,'xy'), reply(3),
    click(2), input(0,'abc'), click(0), input(0,'x'), reply(4),
    click(2), input(0,'abc'), click(4), input(0,'x'), reply(5),
  ],
  submit: [click(0), enter(0), enter(1), enter(2), click(3), enter(0), click(1), click(3),
    click(4), click(0), enter(0), click(4), click(5), click(0)],
  'submit-effect': [click(0), click(0)],
  'controlled-drafts': [
    input(0,'Rejected title'), input(1,'Rejected notes'), click(0), click(1),
    click(2), input(0,'Accepted title'), input(1,'Accepted notes'), click(0),
  ],
  'controlled-same-turn': [input(0,'Much longer rejected title'), input(1,'Much longer rejected message')],
  'button-types': [enter(0), click(6), enter(0), click(0), click(2), click(6), click(0),
    enter(2), click(1), click(2), click(3), click(4), click(5), click(7), click(0), enter(0), click(0)],
  'reset-button': [input(0,'Edited note'), click(0)],
  'reset-constant': [input(0,'Edited note'), click(0)],
  'reset-dynamic': [input(0,'Edited note'), click(0), click(1), click(0)],
  'textarea-children': [click(0), input(1,'Local letter'), input(0,'Local starter'), input(2,'Local controlled'), click(1)],
  templates: [
    input(0, 'Local draft'), input(5, 'Local first row'), input(7, 'Local second row'),
    input(9, 'Local static text'), change(3, true), click(0), click(1), click(2), click(3),
  ],
  ownership: [
    input(0, 'Local edit'), click(2), click(0),
    input(0, 'Same resulting label'), click(0),
    input(0, 'Another edit'), click(1),
    change(1, true), change(2, true), click(2),
    change(1, false), change(2, false),
    change(3, true), click(3), click(3),
    input(4, 'Unbound draft'), input(5, 'Static draft'), click(0),
  ],
};
const refusals = {
  'reset-button': /clots: button type: reset$/,
  'reset-constant': /clots: button type: reset$/,
  'reset-dynamic': /clots: dynamic button type \(can be reset\)$/,
  'unadmitted-button-type': /view attribute type: Type 'null'.*view attribute type: Type '""'.*view attribute type: Type '"other"'/s,
  'unadmitted-null-value': /view attribute value: Type 'null'.*view attribute value: Type 'null'/s,
};

async function record(browser, entry, events) {
  const stage = await mkdtemp(join(tmpdir(), 'clots-form-browser-'));
  const hosted = events.some(event => event.kind === 'reply');
  let server;
  try {
    const app = join(stage, 'examples', 'fixture');
    await mkdir(app, {recursive:true});
    if (hosted) await cp(dirname(entry),app,{recursive:true});
    else await Promise.all([
      copyFile(entry, join(app, 'app.rx')),
      writeFile(join(app, 'host.mjs'), 'export const memoryHost = () => ({api:{}});'),
    ]);
    await Promise.all([
      symlink(join(root, 'frontend'), join(stage, 'frontend')),
      symlink(join(root, 'examples/notes/node_modules'), join(app, 'node_modules')),
      copyFile(join(root, 'examples/notes/web.mjs'), join(app, 'web.mjs')),
      writeFile(join(app, 'style.css'), ''),
    ]);
    const {serveNotes} = await import(pathToFileURL(join(app, 'web.mjs')));
    server = await serveNotes();
    const page = await browser.newPage();
    try {
      page.setDefaultTimeout(4000);
      const errors = [];
      page.on('pageerror', error => errors.push(error));
      await page.goto(`${server.url}/?test`);
      await page.waitForFunction(() => window.notesTest);
      const buttons = page.locator('main button'), inputs = page.locator('main input, main textarea');
      const frames = [];
      for (const event of events) {
        if (event.kind === 'click') await buttons.nth(event.button).click();
        if (event.kind === 'key') await inputs.nth(event.target.index).press(event.key);
        if (event.kind === 'input') await inputs.nth(event.input).fill(event.value);
        if (event.kind === 'change') await inputs.nth(event.input).setChecked(event.checked);
        if (event.kind === 'reply') await page.evaluate(id => window.notesTest.host.reply(id), event.request);
        frames.push(await page.evaluate(async hosted => {
          await new Promise(resolve => requestAnimationFrame(resolve));
          window.notesTest.flush();
          if (hosted) {
            await new Promise(resolve => requestAnimationFrame(resolve));
            window.notesTest.flush();
          }
          if (window.notesTest.error()) throw Error(window.notesTest.error());
          const text = el => el.textContent.replace(/\s+/g, ' ').trim();
          const active = document.activeElement;
          const buttons = [...document.querySelectorAll('main button')];
          const inputs = [...document.querySelectorAll('main input, main textarea')];
          const focus = buttons.includes(active) ? {kind:'button',index:buttons.indexOf(active)}
            : inputs.includes(active) ? {kind:'input',index:inputs.indexOf(active)} : null;
          return {
            nativeLeaves: [...document.querySelectorAll('main p, main button')].map(text),
            buttons: buttons.map(el => ({text:text(el), disabled:el.matches(':disabled')})),
            inputs: inputs.map(el => ({
              type:el.type, disabled:el.matches(':disabled'),
              ...(el.type === 'checkbox' ? {checked:el.checked} : {value:el.value}),
            })),
            ...(active.selectionStart != null ? {selection:[active.selectionStart,active.selectionEnd]} : {}),
            focus,
            pending: window.notesTest.host.pending?.() ?? [],
          };
        }, hosted));
        assert.deepEqual(errors, []);
      }
      return frames;
    } finally {
      await page.close();
    }
  } finally {
    server?.close();
    await rm(stage, {recursive:true, force:true});
  }
}

const [mode, only, ...extra] = process.argv.slice(2);
assert.ok(!extra.length && (!mode || ['browser','native'].includes(mode)) && (!only || Object.hasOwn(scenarios, only)));
const suites = [];
const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
try {
  for (const [milestone, steps] of Object.entries(scenarios)) {
    if (only && only !== milestone) continue;
    const entry = join(import.meta.dirname, milestone, 'app.rx');
    const events = [{kind:'mount'}, ...steps];
    suites.push({milestone, events, frames:await record(browser, entry, events)});
  }
  console.log(JSON.stringify({chromium:browser.version(), solid:'2.0.6', suites}, null, 2));
} finally {
  await browser.close();
}
if (mode !== 'browser') {
  let failed = false;
  for (const suite of suites) {
    const entry = join(import.meta.dirname, suite.milestone, 'app.rx');
    try {
      if (Object.hasOwn(refusals,suite.milestone)) {
        await assert.rejects(() => generate(entry), refusals[suite.milestone]);
        console.log(`${suite.milestone}: refused by name`);
        continue;
      }
      const comparison = suite.milestone === 'button-types' ? suite
        : {...suite, frames:suite.frames.map(({focus, ...fields}) => fields)};
      const actual = compareNative(await generate(entry), comparison, entry);
      // These ASCII insertions use the same byte/character offsets on both
      // targets. Echoing an accepted edit must not disturb the editor caret.
      if (suite.milestone === 'controlled-drafts' || suite.milestone === 'controlled-same-turn') {
        for (const [i, event] of suite.events.entries()) if (event.kind === 'input')
          assert.deepEqual(actual[i].selection, suite.frames[i].selection, `edit ${i}: caret`);
      }
      console.log(`${suite.milestone}: ${suite.frames.length} native frames match Chromium`);
    } catch (error) {
      console.error(suite.milestone, error);
      failed = true;
    }
  }
  if (failed) process.exitCode = 1;
}
