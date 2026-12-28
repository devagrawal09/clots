// Replay the recorded Notes app on the pinned RX compiler and Solid 2.0.6.
//   node --conditions=browser tests/engine/notes.mjs [all|m2|m3|m4] [notes-dir] > notes.json
//   node --conditions=browser tests/engine/notes.mjs controls [fixture-dir] > controls.json
// Run npm ci --prefix tests/engine and scripts/setup.sh first. No browser/Blood.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {compileSolid, solidStyle, visible} from './solid.mjs';
import {axLayoutRules, axNameReader} from './ax-names.mjs';

const defaultDir = resolve(import.meta.dirname, '../../examples/notes');
const controlsDir = join(import.meta.dirname, 'controls');
const milestones = ['m2', 'm3', 'm4'];

// The milestone paths are subsets of the actual recording, run from fresh
// state. Reply steps keep their recording provenance but target the active
// request in the subset, not the original recording's request number.
const m2Steps = [
  1, 4, 5, 10, 11, 15, 17, 26, 27, 28, 31, 32, 40, 41, 49, 50, 51, 54,
];
const m3Steps = [
  // Land each save immediately and successfully. 16 and 45 are the
  // original (failed) reply steps reused as successful replies here.
  1, 4, 5, 6, 7, 8, 16, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19,
  20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 33, 31, 32, 34, 35,
  36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 48, 49, 50, 51, 52, 53, 54,
];

const isElement = node => node.kind === 'el';
const isInput = node => node.tag === 'input' || node.tag === 'textarea';
const isCheckbox = node => node.tag === 'input' && node.props.type === 'checkbox';
const isButton = node => node.tag === 'button';
const folded = text => text.replace(/\s+/gu, ' ').trim();
const disabled = node => Boolean(node.props.disabled);

function* walk(node) {
  yield node;
  if (isElement(node)) for (const child of node.children) yield* walk(child);
}

function ancestor(node, tag) {
  for (let at = node.parent; at; at = at.parent) if (at.tag === tag) return at;
}

const textNodes = node => [...walk(node)].filter(n => n.kind === 'text' && folded(n.text));
const label = node => textNodes(node).map(n => folded(n.text)).join(' ');
const rawText = node => node.kind === 'text' ? node.text : node.children.map(rawText).join('');

// Native flattens a button's text subtree to a single label. Keep that
// projection apart from the individual leaves used by the browser recording.
function nativeLeaves(node) {
  const leaves = [];
  visible(node,leaves,[]);
  return leaves.filter(text=>folded(text));
}
const submitButton = node => isButton(node) && (node.props.type ?? 'submit') === 'submit';

function findOne(live, test, description) {
  const found = live.filter(test);
  assert.equal(found.length, 1, `expected exactly one ${description}, found ${found.length}`);
  return found[0];
}

function controls(root) {
  const live = [...walk(root)].filter(isElement);
  return {live, inputs: live.filter(isInput), buttons: live.filter(isButton)};
}

function nativeTarget(view, node) {
  if (isInput(node)) return {kind: 'input', index: view.inputs.indexOf(node)};
  assert.ok(isButton(node));
  return {kind: 'button', index: view.buttons.indexOf(node)};
}

// Only scenario decoding uses business selectors. The resulting event stream
// has no Notes-specific operations and addresses the preceding displayed frame.
function target(view, [op, name]) {
  switch (op) {
    case 'click': return findOne(view.buttons, n => label(n) === name, `button "${name}"`);
    case 'folder': return findOne(view.buttons, n => String(n.props['data-folder']) === String(name), `folder ${name}`);
    case 'note':
    case 'pin': {
      const row = findOne(view.live, n => String(n.props['data-note']) === String(name), `note row ${name}`);
      return findOne([...walk(row)], op === 'note' ? isButton : isCheckbox, `${op} in row ${name}`);
    }
    case 'field':
    case 'press': {
      const forIds = view.live.filter(n => n.tag === 'label' && label(n) === name).map(n => n.props.for);
      const textboxes = view.inputs.filter(n => !isCheckbox(n) &&
        (n.props['aria-label'] === name || (n.props.id && forIds.includes(n.props.id))));
      const namedButtons = op === 'press' ? view.buttons.filter(n => label(n) === name) : [];
      return findOne([...textboxes, ...namedButtons], () => true, `control "${name}"`);
    }
    default: throw Error(`No element for ${op}`);
  }
}

// Universal has no browser event defaults. Model only the user-facing
// defaults that this trace exercises, dispatching the actual RX handlers.
// No host, application data writes, or reactive rules are modeled here.
function fire(node, property, currentTarget = {}) {
  const handler = node.props[property];
  let cancelled = false;
  if (typeof handler === 'function') {
    handler({target: currentTarget, currentTarget, preventDefault() { cancelled = true; }});
  }
  return !cancelled;
}

function clickable(node) {
  return !disabled(node) && (typeof node.props.onClick === 'function' ||
    (submitButton(node) && typeof ancestor(node, 'form')?.props.onSubmit === 'function'));
}

function activate(node) {
  assert.ok(clickable(node), `button "${label(node)}" is not clickable`);
  if (fire(node, 'onClick') && submitButton(node)) {
    const form = ancestor(node, 'form');
    if (form) fire(form, 'onSubmit');
  }
}

function positional(previous, authored) {
  const [op, , value] = authored;
  const node = target(previous, authored);
  const address = nativeTarget(previous, node);
  if (op === 'field') return {kind: 'input', input: address.index, value};
  if (op === 'pin') return {kind: 'change', input: address.index, checked: !node.props.checked};
  if (op === 'press') return {kind: 'key', target: address, key: value};
  return {kind: 'click', button: address.index};
}

function dispatch(previous, event) {
  const {kind, button, input, target, value, checked, key} = event;
  if (kind === 'label') {
    const label = previous.live.filter(n=>n.tag==='label')[event.label];
    const control = label.props.for ? previous.live.find(n=>n.props.id===label.props.for) : [...walk(label)].find(isInput);
    assert.ok(control && !disabled(control));
    if (isCheckbox(control)) fire(control,'onChange',{checked:!control.props.checked});
    return control;
  }
  const node = kind === 'key'
    ? (target.kind === 'button' ? previous.buttons : previous.inputs)[target.index]
    : kind === 'click' ? previous.buttons[button] : previous.inputs[input];
  assert.ok(node && !disabled(node), `not a live enabled control: ${JSON.stringify(event)}`);
  if (kind === 'input') {
    assert.equal(typeof node.props.onInput, 'function', 'missing onInput');
    fire(node, 'onInput', {value});
  } else if (kind === 'change') {
    assert.equal(typeof node.props.onChange, 'function', 'missing onChange');
    fire(node, 'onChange', {checked});
  } else if (kind === 'click' || (kind === 'key' && key === 'Enter' && isButton(node))) {
    activate(node);
  } else if (kind === 'key' && key === 'Tab') {
    const order = previous.live.filter(n => (isInput(n) || isButton(n)) && !disabled(n));
    return order[order.indexOf(node) + 1];
  } else if (kind === 'key' && key === 'Enter' && node.tag === 'input') {
    const form = ancestor(node, 'form');
    assert.ok(form, 'Enter target must have an enclosing form');
    const submit = [...walk(form)].find(submitButton);
    assert.ok(submit && !disabled(submit), 'implicit submission must have an enabled submitter');
    activate(submit);
  } else {
    throw Error(`Unsupported event ${JSON.stringify(event)}`);
  }
  return node;
}

function observedHost(memoryHost) {
  const host = memoryHost();
  const requests = [];
  const replies = new Map();
  const api = Object.fromEntries(Object.entries(host.api).map(([method, ask]) => [method, (...args) => {
    const promise = ask(...args);
    const [request, type, ...actual] = host.pending().at(-1);
    assert.deepEqual(actual, args);
    requests.push({request, type, method, args: structuredClone(actual)});
    // Observe, but return the original promise to Solid. A wrapper promise
    // would introduce a new await boundary and change the recorded timing.
    promise.then(
      value => replies.set(request, {ok: true, value: structuredClone(value)}),
      error => replies.set(request, {ok: false, error: {name: error.name, message: error.message}}),
    );
    return promise;
  }]));
  return {host, api, requests, replies};
}

const attrNames = ['type', 'role', 'id', 'for', 'aria-label', 'placeholder'];
const keyAttrs = ['data-folder', 'data-note'];

function snapshot(root, focused, identities, axRules) {
  const view = controls(root);
  if (!view.live.includes(focused) || disabled(focused)) focused = null;
  const main = findOne(view.live, n => n.tag === 'main', 'main document element');
  const parts = [];
  const rows = [];
  const accessibleName = axNameReader(main, axRules);
  const nodes = [...view.buttons,...view.inputs].map(node=>{
    if (!identities.controls.has(node)) identities.controls.set(node,++identities.control);
    return identities.controls.get(node);
  });
  function visit(node, depth) {
    const indent = '  '.repeat(depth);
    if (node.kind === 'text') {
      const text = folded(node.text);
      if (text) parts.push(`${indent}text ${JSON.stringify(text)}`);
      return;
    }
    const p = node.props;
    const fields = [node.tag];
    for (const k of attrNames) if (p[k] != null) fields.push(`${k}=${JSON.stringify(String(p[k]))}`);
    const noteButton = p['data-note'] != null ? [...walk(node)].find(isButton) : null;
    const selected = p['aria-pressed'] ?? noteButton?.props['aria-pressed'];
    for (const attr of keyAttrs) {
      if (p[attr] == null) continue;
      if (!identities.nodes.has(node)) identities.nodes.set(node, identities.next++);
      const identity = identities.nodes.get(node);
      fields.push(`${attr}=${p[attr]}`, `node=${identity}`);
      rows.push({key: attr, value: p[attr], identity, selected: selected === 'true'});
    }
    if (selected != null) fields.push(`selected=${selected}`);
    if (isCheckbox(node)) fields.push(`checked=${Boolean(p.checked)}`);
    else if (isInput(node)) fields.push(`value=${JSON.stringify(String(p.value ?? ''))}`);
    if (isButton(node) || isInput(node)) fields.push(`disabled=${disabled(node)}`);
    if (node === focused) fields.push('focus');
    parts.push(indent + fields.join(' '));
    for (const child of node.children) visit(child, depth + 1);
  }
  visit(main, 0);
  const buttons = view.buttons.map((node, index) => ({
    index, label: label(node), text: rawText(node), accessibleName: accessibleName(node),
    disabled: disabled(node), clickable: clickable(node),
    ...(node.props['aria-pressed'] != null ? {selected: node.props['aria-pressed'] === 'true'} : {}),
  }));
  const inputs = view.inputs.map((node, index) => ({
    index, type: isCheckbox(node) ? 'checkbox' : node.tag === 'textarea' ? 'textarea' : 'text',
    accessibleName: accessibleName(node),
    ...(isCheckbox(node) ? {checked: Boolean(node.props.checked)} : {value: String(node.props.value ?? '')}),
    disabled: disabled(node),
  }));
  return {
    view, focused, tree: parts.join('\n'),
    frame: {
      leaves: textNodes(main).map(node => node.text), nativeLeaves: [...nativeLeaves(main)],
      buttons, nodes, clickable: buttons.filter(button => button.clickable).map(button => button.index),
      inputs, focus: focused ? nativeTarget(view, focused) : null, rows,
    },
  };
}

function checkRecorded(want, got, step) {
  if (got === want) return;
  const a = want?.split('\n') ?? [], b = got.split('\n');
  let i = 0;
  while (i < Math.max(a.length, b.length) && a[i] === b[i]) i++;
  assert.equal(b[i], a[i], `recording step ${step}, line ${i + 1}`);
}

async function settle(app) {
  // Match the recording's two checkpoints while allowing the host promises
  // and Solid work to settle, without awaiting unanswered host requests.
  await setImmediate();
  app.flush();
  await setImmediate();
  app.flush();
}

// Run positional events against the same renderer, control defaults and
// host observation, whether decoded from a recording or authored directly.
async function replay(compiled, memoryHost, turns, milestone, axRules, presentation) {
  const wire = observedHost(memoryHost);
  const app = compiled.mount({api: wire.api});
  const identities = {nodes: new WeakMap(), next: 1, controls:new WeakMap(), control:0};
  const events = [], frames = [];
  let previous, focused, requestCount = 0;
  try {
    for (const [index, {authored, prepare, verify, recordedStep}] of turns.entries()) {
      try {
        let event = prepare(previous, wire.host.pending(), frames.at(-1));
        if (event.kind === 'reply') {
          const {request, ok} = event;
          wire.host.reply(request, ok);
          await settle(app);
          const reply = wire.replies.get(request);
          assert.ok(reply, `request ${request} did not settle`);
          assert.ok(!reply.ok || ok, `request ${request} succeeded despite scripted failure`);
          event = {kind:'reply', request, ...reply, accept:ok};
        } else {
          if (event.kind !== 'mount') focused = dispatch(previous, event);
          await settle(app);
        }
        const accepted = turns[index].accepted ?? [];
        for (const expected of accepted) {
          const actual = wire.host.pending().find(p=>p[0]===expected[0]) ?? (!verify && wire.host.pending().at(-1));
          assert.ok(actual, `missing request for ${expected[1]}`);
          if (verify) assert.deepEqual(actual,expected);
          else assert.equal(actual[1],expected[1]);
          (event.after ??= []).push(actual[0]);
          wire.host.reply(actual[0],true);
          await settle(app);
        }
        for (const next of app.takeFocus()) focused = next;
        const {view, focused: liveFocus, tree, frame} = snapshot(app.root, focused, identities, axRules);
        focused = liveFocus;
        previous = view;
        const pending = wire.host.pending().map(([request]) => wire.requests.find(r => r.request === request));
        assert.ok(pending.every(Boolean));
        verify?.(tree, wire.host.pending());
        events.push(event);
        const display = presentation && {
          dark: presentation.dark,
          styles: view.live.flatMap(node => {
            const style = solidStyle(node, presentation.palette, presentation.dark);
            return style ? [style] : [];
          }),
        };
        frames.push({...frame, ...display, recordedStep, requests: wire.requests.slice(requestCount), pending});
        requestCount = wire.requests.length;
      } catch (error) {
        throw Error(`${milestone} event ${index + 1}: ${JSON.stringify(authored)}`, {cause: error});
      }
    }
    assert.deepEqual(wire.host.pending(), [], `${milestone}: pending requests after the last frame`);
    return {milestone, events, frames};
  } finally {
    app.close();
  }
}

function notesTurns(scenario, recording, milestone) {
  const steps = milestone === 'm2' ? m2Steps : milestone === 'm3' ? m3Steps : scenario.map((_, i) => i + 1);
  const recorded = milestone === 'm4';
  return steps.map((recordedStep, index) => {
    const authored = scenario[recordedStep - 1];
    const acknowledged = recording[recordedStep-1].match(/^accepted (.+)$/m)?.[1];
    return {
      authored, recordedStep, accepted: acknowledged ? JSON.parse(acknowledged) : [],
      prepare(previous, pending, last) {
        const [op, id, ok] = authored;
        if (op === 'mount') return {kind: 'mount'};
        if (op !== 'reply') return positional(previous, authored);
        if (recorded) {
          // Legacy scenarios identify explicit replies by ordinal. Inline
          // acknowledgments in the recording advance the host IDs too.
          const remaining = JSON.parse(recording[index].split('\n')[1].slice(8));
          const released = pending.filter(([n])=>!remaining.some(([k])=>k===n));
          assert.equal(released.length,1,`expected one pending request to settle at ${recordedStep}`);
          return {kind:'reply',request:released[0][0],ok};
        }
        assert.equal(pending.length, 1, 'immediate reply must follow the only pending request');
        const request = pending[0][0];
        assert.deepEqual(last.requests.map(r => r.request), [request],
          'immediate reply must follow the turn that made the request');
        return {kind: 'reply', request, ok: true};
      },
      verify: recorded ? (tree, pending) => {
        const header = `${String(recordedStep).padStart(2, '0')} ${JSON.stringify(authored)}`;
        checkRecorded(recording[index], `${header}\npending ${JSON.stringify(pending)}${acknowledged ? `\naccepted ${acknowledged}` : ''}\n${tree}`, recordedStep);
      } : undefined,
    };
  });
}

function readLayoutRules(dir) {
  try { return axLayoutRules(readFileSync(join(dir, 'style.css'), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function notesOracles(dir, selected = milestones, presentation) {
  dir = resolve(dir);
  assert.ok(selected.length && selected.every(m => milestones.includes(m)));
  const read = file => readFileSync(join(dir, file), 'utf8');
  const scenario = JSON.parse(read('scenario.json'));
  const recording = read('recording.txt').trimEnd().split('\n\n');
  assert.ok(scenario.length >= Math.max(...m2Steps,...m3Steps));
  assert.equal(recording.length, scenario.length);
  const {memoryHost} = await import(pathToFileURL(join(dir, 'host.mjs')).href);
  const compiled = await compileSolid(join(dir, 'app.rx'), {palette: presentation?.palette, markRows: false});
  const axRules = readLayoutRules(dir);
  const suites = [];
  for (const milestone of selected) suites.push(await replay(compiled, memoryHost,
    notesTurns(scenario, recording, milestone), milestone, axRules, presentation));
  return {version: 1, solid: '2.0.6', suites};
}

export async function controlsOracle(dir = controlsDir, presentation) {
  dir = resolve(dir);
  const events = JSON.parse(readFileSync(join(dir, 'events.json'), 'utf8'));
  assert.equal(events[0]?.kind, 'mount', 'control trace must begin at mount');
  assert.ok(events.slice(1).every(e => e.kind !== 'mount'), 'control trace may mount only once');
  const {memoryHost} = await import(pathToFileURL(join(dir, 'host.mjs')).href);
  const compiled = await compileSolid(join(dir, 'app.rx'), {palette: presentation?.palette, markRows: false});
  const suite = await replay(compiled, memoryHost,
    events.map((event, i) => ({authored: event, recordedStep: i + 1, prepare: () => event})), 'm3', readLayoutRules(dir), presentation);
  return {version: 1, solid: '2.0.6', suites: [suite]};
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [milestone = 'all', dir, ...rest] = process.argv.slice(2);
  assert.ok(!rest.length && ['all', 'controls', ...milestones].includes(milestone),
    'usage: notes.mjs [all|m2|m3|m4|controls] [fixture-dir]');
  const data = milestone === 'controls' ? await controlsOracle(dir)
    : await notesOracles(dir ?? defaultDir, milestone === 'all' ? milestones : [milestone]);
  console.log(JSON.stringify(data, null, 2));
}
