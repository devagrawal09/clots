// After scripts/setup.sh and npm ci --prefix examples/notes:
// CHROMIUM=/path/to/chrome-headless-shell node --conditions=browser tests/engine/effects/chromium.mjs
import assert from 'node:assert/strict';
import {copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const here = import.meta.dirname;
const root = resolve(here, '../../..');
const notes = join(root, 'examples/notes');
const from = path => import(pathToFileURL(path).href);
const events = JSON.parse(await readFile(join(here, 'events.json'), 'utf8'));
const buttons = 'main button';
const inputs = 'main input, main textarea';

// Reuse the pinned Notes browser build and mount path, with a different RX
// entry point and no host calls. Neither the app nor compiler is monkeypatched.
export async function withFixture(name, use, source, {api,host,observeLog = false} = {}) {
  const stage = await mkdtemp(join(tmpdir(), 'clots-effects-'));
  const app = join(stage, 'examples', name);
  let server;
  try {
    await mkdir(app, {recursive: true});
    await Promise.all([
      symlink(join(root, 'frontend'), join(stage, 'frontend')),
      symlink(join(notes, 'node_modules'), join(app, 'node_modules')),
      observeLog ? (async () => {
        // Expose the existing pinned RX runtime log to this test, without
        // editing the production Notes fixture or replacing its log function.
        const body = await readFile(join(notes, 'web.mjs'), 'utf8');
        const anchor = 'window.notesTest = { host, flush, error: () => app.asyncError?.stack };';
        assert.equal(body.split(anchor).length, 2, 'Notes test export changed');
        await writeFile(join(app, 'web.mjs'), body.replace(anchor,
          'window.notesTest = { host, flush, error: () => app.asyncError?.stack, log: () => app.log.slice() };'));
      })() : copyFile(join(notes, 'web.mjs'), join(app, 'web.mjs')),
      source === undefined ? copyFile(join(here, `${name}.rx`), join(app, 'app.rx')) : writeFile(join(app, 'app.rx'), source),
      writeFile(join(app, 'style.css'), ''),
      ...(api ? [writeFile(join(app, 'api.d.rx'), api)] : []),
      writeFile(join(app, 'host.mjs'), host ?? 'export const memoryHost = () => ({api: {}});'),
    ]);
    const {serveNotes} = await from(join(app, 'web.mjs'));
    server = await serveNotes();
    return await use(server.url);
  } finally {
    if (server) await server.close();
    await rm(stage, {recursive: true, force: true});
  }
}

export async function replay(browser, name, stream, {observeLog = false} = {}) {
  return withFixture(name.split(':')[0], async url => {
    const page = await browser.newPage({viewport: {width: 900, height: 720}});
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Assign IDs by first observation in DOM order, not by the element's
    // declared id. Reused/recreated row controls are distinguishable.
    await page.addInitScript(() => {
      const identities = new WeakMap();
      let next = 1;
      globalThis.effectOracleNode = node => {
        if (!identities.has(node)) identities.set(node, next++);
        return identities.get(node);
      };
    });
    try {
      await page.goto(`${url}/?test`);
      await page.waitForFunction(() => window.notesTest);
      const frames = [];
      for (const [i, event] of stream.entries()) {
        try {
          switch (event.kind) {
            case 'mount': assert.equal(i, 0); break;
            case 'click': await page.locator(buttons).nth(event.button).click(); break;
            case 'input': await page.locator(inputs).nth(event.input).fill(event.value); break;
            default: throw Error(`Unsupported replay event: ${event.kind}`);
          }
          const snapshot = () => page.evaluate(async ([buttonSelector, inputSelector]) => {
            await new Promise(resolve => requestAnimationFrame(resolve));
            window.notesTest.flush();
            const buttons = [...document.querySelectorAll(buttonSelector)];
            const inputs = [...document.querySelectorAll(inputSelector)];
            const active = document.activeElement;
            const buttonIndex = buttons.indexOf(active), inputIndex = inputs.indexOf(active);
            return {
              focus: inputIndex >= 0 ? {kind: 'input', index: inputIndex} :
                buttonIndex >= 0 ? {kind: 'button', index: buttonIndex} : null,
              buttons: buttons.map(el => ({text: el.textContent, disabled: el.matches(':disabled')})),
              inputs: inputs.map(el => ({
                id: el.id, node: effectOracleNode(el), type: el.localName === 'textarea' ? 'textarea' : el.type,
                disabled: el.matches(':disabled'), value: el.value,
                selection: {start: el.selectionStart, end: el.selectionEnd, direction: el.selectionDirection},
              })),
              outputs: Object.fromEntries([...document.querySelectorAll('main p[id]')]
                .map(el => [el.id, el.textContent])),
              rows: [...document.querySelectorAll('main [data-row]')]
                .map(el => ({id: el.dataset.row, node: effectOracleNode(el)})),
              ...(window.notesTest.log ? {logs: window.notesTest.log()} : {}),
              error: window.notesTest.error() ?? null,
            };
          }, [buttons, inputs]);
          const first = await snapshot(), settled = await snapshot();
          assert.deepEqual(settled, first, 'frames did not agree after flush and a second animation frame');
          assert.equal(settled.error, null);
          assert.deepEqual(errors, []);
          const {error, ...frame} = settled;
          frames.push(frame);
        } catch (cause) {
          throw Error(`${name} frame ${i}: ${JSON.stringify(event)}`, {cause});
        }
      }
      return {name, events: stream, frames};
    } finally {
      await page.close();
    }
  }, undefined, {observeLog});
}

export async function captureEffects() {
  const {chromium} = await from(join(notes, 'node_modules/playwright/index.mjs'));
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const suites = [];
    for (const [name, stream] of Object.entries(events)) suites.push(await replay(browser, name, stream));
    return {version: 1, chromium: browser.version(), solid: '2.0.6', suites};
  } finally {
    await browser.close();
  }
}

const input = index => ({kind: 'input', index});
const button = index => ({kind: 'button', index});
function appended(frames) {
  let previous = '';
  return frames.map(({outputs}, step) => {
    const {journal} = outputs;
    assert.ok(journal.startsWith(previous), `journal lost entries at frame ${step}`);
    const next = journal.slice(previous.length);
    previous = journal;
    return next;
  });
}

export function assertEffects({suites}) {
  const [{frames: lifecycle}, {frames: focus}] = suites;
  const named = name => suites.find(suite => suite.name === name).frames;
  assert.deepEqual(appended(named('ordering')), [
    'FDABC12', 'A12DFC', '', 'A12DFC', 'BA12DFC', 'AB12DFC', '', 'A12DF', 'C', 'BA12DFC', '', 'AB12DFC',
  ], 'FIFO by actual writes and dependency height; row subscriptions survive moves');
  assert.deepEqual(appended(named('subscriptions')), [
    'SXLRAB', 'XLRABS', 'RXLBAS', 'S', 'LRXABS', 'RXLBAS', 'S', 'LXRABS', 'RLXBAS',
  ], 'subscribers that switch inputs take a new position only on the edges they rejoin');
  assert.deepEqual(appended(named('creating')), ['TM1', 'T1MC', '2T1MC', 'T12M', 'T31MC'],
    'new owners join existing effects at their creator’s queue position');
  assert.deepEqual(appended(named('unwind')), ['O123', '', '-3-2-1o'],
    'disposing an ancestor unwinds registrations, not the moved screen order');
  assert.deepEqual(appended(named('unwind:clear')), ['O123', '', '-2-1-3', 'o'],
    'clearing a retained list instead unwinds the creator’s removal stack');
  const tree = named('tree').map(f => f.inputs);
  assert.equal(tree[4][3].node, tree[0][0].node, 'reversing parents retains each keyed child');
  assert.equal(tree[4][5].value, 'local', 'the grandchild keeps its edit too');
  assert.notEqual(tree[5][3].node, tree[4][3].node, 'a different parent starts a new lifetime');
  assert.equal(tree[5][3].value, 'Group 3');
  assert.equal(tree[8][2].node, tree[0][4].node, 'nested child and grandchild reorder by key');
  assert.equal(tree[8][2].value, 'stays');
  const slots = named('positional').map(f => f.inputs);
  assert.equal(slots[4][0].node, slots[0][0].node, 'a different field named id does not override key code');
  assert.equal(slots[4][0].value, 'first slot');
  const copies = named('copies');
  assert.deepEqual(copies.map(f => f.focus), [null, input(2), input(2), button(2), input(4), button(3), input(4)]);
  assert.deepEqual(copies[3].inputs.map(el => el.value), ['A2','A1','B2','local','C2','C1','D2','D1']);
  assert.equal(copies[5].outputs.journal, 'D2D1C2C1B2B1A2A1');
  assert.deepEqual(appended(named('reveal')), ['ML', 'ML234', 'ML', 'ML123'],
    'earlier source and length effects run before owners born from the filtered list');
  assert.deepEqual(appended(named('twins')), ['AC', 'acBD', 'bdAC'],
    'one flag retires siblings in subscriber order before the replacements run');
  assert.deepEqual(appended(named('slots')), ['nbacNCBA', 'CABNcabn', 'CNcn'],
    'removed index, remaining indices and length each notify direct readers before memo readers');
  assert.deepEqual(appended(named('parts:direct')), ['HL', 'HL']);
  assert.deepEqual(appended(named('property-order')), ['NHTLR', 'THNRL', 'LRHTN', 'RTLH'],
    'replacement deletes absent properties first, then writes own keys; path edits retain write order');
  assert.deepEqual(appended(named('length-first')), ['LH', 'H', 'HL', 'HL']);
  assert.deepEqual(appended(named('length-first:direct')), ['LH', 'HL', 'L', 'HL']);
  assert.deepEqual(appended(named('parts')), ['HL', 'H', 'HL', 'HL']);
  assert.deepEqual(appended(named('parts:reverse')), ['HL', 'L', 'HL', 'H', 'HL'],
    'replacing a store notifies changed indices before length, independent of registration order');
  const start = 'FA1B1A2B2A3B3L';
  assert.deepEqual(appended(named('dispose')), [start, '', 'b1a1b3a3fl', 'b2a2'],
    'a move retains effects; a removal unwinds the displaced owners');
  assert.deepEqual(appended(named('dispose:forward')), [start, 'b3a3b2a2b1a1fl']);
  assert.deepEqual(appended(named('dispose:reverse')), [start, 'b3a3b2a2b1a1lf'],
    'changing the order of sibling notifications also changes their teardown order');
  assert.deepEqual(appended(lifecycle), [
    '|first:0:zero:peek0|second:0:zero|mount|child:0|row:1:0|row:2:0',
    '|clean:0:zero|first:1:both:peek0|second:1:both|row-clean:1:0|row:1:1|row-clean:2:0|row:2:1|child-clean:0|child:1',
    '', // changing a source read only in the apply does not re-run it
    '', // writing the same input values does not re-run it or clean it up
    '|clean:1:both|first:1:single:peek1|second:1:single',
    '|child-clean:1|unmount|clean:1:single|first:2:single:peek1|second:2:single|row-clean:1:1|row:1:2|row-clean:2:1|row:2:2',
    '|mount|child:2', // the first apply for the new child sees the settled input
    '', // moved owners retain their effects with unchanged inputs
    '|row-clean:1:2',
  ], 'effect apply order, dependency isolation, and cleanup with original inputs');
  assert.deepEqual(lifecycle.map(f => f.outputs.write), [
    '0:zero', '1:both', '1:both', '1:both', '1:single', '2:single', '2:single', '2:single', '2:single',
  ], 'writes from apply are visible in the resulting frame');
  assert.deepEqual(lifecycle.map(f => f.outputs.unrelated), ['0', '0', '1', '1', '1', '1', '1', '1', '1']);
  assert.deepEqual(lifecycle.map(f => f.outputs.child), [
    'Child', 'Child', 'Child', 'Child', 'Child', undefined, 'Child', 'Child', 'Child',
  ], 'child is removed in the same turn its input changes');
  const [first, second] = lifecycle[0].rows;
  assert.deepEqual(lifecycle.map(f => f.rows), [
    ...Array.from({length: 7}, () => [first, second]), [second, first], [second],
  ], 'row owners survive reorder');

  assert.deepEqual(focus.map(f => f.focus), [
    null, input(0), input(0), null, null, input(3), button(4), button(5),
    input(3), button(5), button(6), input(5), input(4), input(0), input(1),
  ], 'focus, selection/blur, re-mounted targets, no-ops, moved row, and typing handoff');
  assert.deepEqual(appended(focus), [
    '', '|focus:focus', '|focus:select', '|focus:ordered|blur:ordered', '|blur:blur',
    '|appear', '', '|stale', '|appear', '|stale', '|disabled', '', '', '|focus:handoff', '|select:draft',
  ], 'methods are attempted even for detached and disabled controls');
  const field = (step, id) => {
    const field = focus[step].inputs.find(el => el.id === id);
    assert.ok(field, `missing ${id} at frame ${step}`);
    return field;
  };
  const range = (step, id, start, end) => {
    const selection = field(step, id).selection;
    assert.deepEqual([selection.start, selection.end], [start, end], `${id} selection at frame ${step}`);
  };
  range(1, 'title', 14, 14);
  range(2, 'title', 0, 14);
  range(3, 'title', 0, 14);
  range(4, 'title', 7, 7);
  assert.equal(field(4, 'title').value, 'blur me');
  range(5, 'new-title', 0, 9);
  range(8, 'new-title', 0, 9);
  assert.ok(!focus[6].inputs.some(el => el.id === 'new-title'));
  assert.notEqual(field(5, 'new-title').node, field(8, 'new-title').node);
  assert.equal(field(8, 'new-title').node, field(9, 'new-title').node);
  assert.ok(field(10, 'disabled').disabled);
  assert.deepEqual(field(12, 'row-b'), field(11, 'row-b'), 'focused row moved with its DOM node and edited value');
  assert.equal(field(12, 'row-b').value, 'Edited B');
  assert.equal(field(13, 'draft').value, 'keep my draft');
  assert.equal(focus[13].outputs['draft-source'], 'keep my draft');
  range(13, 'draft', 13, 13);
  range(14, 'draft', 0, 13);
  assert.equal(field(14, 'draft').value, 'keep my draft');
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const trace = await captureEffects();
  assertEffects(trace);
  console.log(JSON.stringify(trace, null, 2));
}
