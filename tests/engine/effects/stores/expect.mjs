import assert from 'node:assert/strict';

// Expected applies per published frame. Compare them as sets of site names:
// unrelated effects' relative order is recorded in the trace, not prescribed
// by this store-dependency test.
const matrix = {
  pin: [
    'list book child selected direct', 'direct', '', '', 'direct selected', 'selected', 'selected',
    'direct selected', '', '', '', '', '', '', '', '', '', '', '', '', 'child', 'child', '', '', '',
  ],
  main: [
    'list book child selected direct', 'list direct', 'list', 'list', 'list direct selected',
    'list selected', 'list selected', 'list direct selected', '', '',
    'book', 'book', 'book', 'book', 'book', 'child book', 'child book', 'child book', 'child book',
    'child book', 'child book', 'book child', '', '', '',
  ],
};
const draft = {
  pin: ['list book child sizes', 'sizes', 'sizes', 'sizes', 'sizes', 'sizes', 'sizes'],
  main: ['list book child sizes', 'list sizes', 'list sizes', 'book sizes', 'book sizes', 'child book sizes', 'child book sizes'],
};
const row = (n, mark = 0) => ({n, mark});
const listStates = [
  [row(1), row(10)], [row(2), row(10)], [row(2), row(10, 7)], [row(2), row(11, 7)],
  [row(12), row(11, 7)], [row(12), row(11, 7), row(20)], [row(12), row(11, 7)],
  [row(30, 1), row(31, 2)],
];
const group = (flag = 1, item = 1, items = [1]) => ({flag, item: row(item), items: items.map(n => row(n))});
const initial = group();
const outerEdits = [group(2), group(2, 2), group(2, 3), group(2, 3, [1, 4]), group(2, 3)];
const innerEdits = [...outerEdits, group(3, 5, [6]), group(10, 11, [12])];
const sizeStates = ['1:1:1', '2:1:1', '1:1:1', '1:2:1', '1:1:1', '1:1:2', '1:1:1'];
const allComputed = 'filterMemo filterInline mapMemo mapInline';
const filters = 'filterMemo filterInline';
const computed = [allComputed, 'mapMemo mapInline', '', '', filters, allComputed,
  allComputed, allComputed, '', filters];

function matrixState(outputs, step, where) {
  const list = listStates[Math.min(step, listStates.length-1)];
  const parent = step < 10 ? initial : step >= 21 ? group(7, 8, [9]) : outerEdits[Math.min(step-10, 4)];
  const child = step < 15 ? initial : innerEdits[Math.min(step-15, 6)];
  // Check that every mutation actually landed even when its effect is silent.
  assert.deepEqual(JSON.parse(outputs['list-now']), list, where);
  assert.deepEqual(JSON.parse(outputs['book-now']), {...parent, child}, where);
  assert.deepEqual(JSON.parse(outputs['child-now']), child, where);
  assert.deepEqual(JSON.parse(outputs['selected-now']), list.filter(n => n.n >= 10), where);
  assert.equal(outputs['direct-now'], String(list[0].n), where);
  assert.equal(outputs.unrelated, step >= 23 ? '1' : '0', where);
}

function draftState(outputs, step, where) {
  const n = x => ({n: x});
  const list = step === 1 ? [n(1), n(11)] : [n(1)];
  const items = step === 3 ? [n(2), n(12)] : [n(2)];
  const child = {items: step === 5 ? [n(3), n(13)] : [n(3)]};
  assert.deepEqual(JSON.parse(outputs['list-now']), list, where);
  assert.deepEqual(JSON.parse(outputs['book-now']), {items, child}, where);
  assert.deepEqual(JSON.parse(outputs['child-now']), child, where);
}

function computedState(outputs, step, where) {
  const n = [1, 2, 2, 2, 2, 3, 3, 3, 4, 10, 10][step];
  const mark = step < 2 ? 0 : step < 4 ? 1 : 2;
  const bag = [
    {n, mark, chosen: step < 7 || step === 9},
    {n: 10, mark: step === 10 ? 2 : 0, chosen: step === 6 || step === 7 || step === 8 || step === 10},
  ];
  assert.deepEqual(JSON.parse(outputs['bag-now']), bag, where);
  const selected = bag.filter(row => row.chosen);
  for (const form of ['Memo', 'Inline']) {
    assert.deepEqual(JSON.parse(outputs[`filter${form}-now`]), selected, where);
    assert.deepEqual(JSON.parse(outputs[`map${form}-now`]), selected.map(({n}) => ({n})), where);
  }
}

export function assertStores({runs}) {
  for (const {variant, suites} of runs) {
    for (const {name, events, chromium} of suites) {
      const expects = {
        minimal: ['whole', variant === 'main' ? 'whole' : ''],
        matrix: matrix[variant],
        drafts: draft[variant],
        computed: [...computed, variant === 'pin' ? filters : ''],
      }[name];
      assert.equal(chromium.length, expects.length);
      const journals = Object.fromEntries(expects[0].split(' ').map(key => [key, '']));
      let previous = [];
      for (const [step, frame] of chromium.entries()) {
        const where = `${variant}/${name} Chromium frame ${step} ${frame.buttons[events[step].button] ?? 'mount'}`;
        assert.deepEqual(frame.log.slice(0, previous.length), previous, `${where}: old log records changed`);
        let expectedValues = frame.outputs;
        if (name === 'minimal') {
          assert.equal(frame.outputs.now, String(step+1), where);
          expectedValues = {'whole-now': frame.outputs.now};
        } else if (name === 'matrix') matrixState(frame.outputs, step, where);
        else if (name === 'computed') computedState(frame.outputs, step, where);
        else {
          draftState(frame.outputs, step, where);
          expectedValues = {...frame.outputs, 'sizes-now': sizeStates[step]};
        }
        const actual = frame.log.slice(previous.length).map(entry => {
          const match = /^log\((\w+), (.*)\)$/s.exec(entry);
          assert.ok(match, `${where}: unexpected RX log ${entry}`);
          const [, key, value] = match;
          assert.ok(Object.hasOwn(journals, key), `${where}: unknown effect ${key}`);
          assert.equal(value, expectedValues[`${key}-now`], `${where}: ${key} argument was not the settled value`);
          journals[key] += `|${value}`;
          return key;
        }).sort();
        assert.deepEqual(actual, expects[step].split(' ').filter(Boolean).sort(), `${where}: effects that applied`);
        for (const [key, value] of Object.entries(journals)) {
          assert.equal(frame.outputs[key], value, `${where}: independent RX log and rendered journal differ for ${key}`);
        }
        previous = frame.log;
      }
    }
  }
}

// Strip repeated button names, diagnostic logs and renderer duplicates, but
// retain each visible text run of every native-compatible Chromium frame.
export function reference(trace) {
  const {runtime, suites} = trace.runs.find(run=>run.variant === 'main');
  return {compiler:trace.compiler, chromium:trace.chromium, solid:trace.solid, runtime,
    suites: Object.fromEntries(suites.filter(s=>s.nativeCompatible).map(({name,chromium})=>{
      const buttons = chromium[0].buttons;
      const outputs = chromium.map(f=>{
        assert.deepEqual(f.buttons,buttons);
        assert.deepEqual(f.nativeLeaves.slice(0,buttons.length),buttons);
        return f.nativeLeaves.slice(buttons.length);
      });
      return [name,{buttons,outputs}];
    }))};
}
