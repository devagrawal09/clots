// Commands run from the repository root. OUT holds evidence, TMPDIR is private
// to one group. Keep the manifest executable: `run.mjs --list` prints it.
import {scenarios} from '../actions/held/scenarios.mjs';
import events from '../effects/events.json' with {type: 'json'};
import mistakes from './mistakes.json' with {type: 'json'};

const node = 'node --conditions=browser';
const engine = `${node} tests/engine`;
// Keep the same group names on each platform. Linux still runs every host-0
// controls probe; these additions require the native macOS offscreen surface.
export const macOnlyUI = {
  'controls/offscreen window opens': null,
  'controls/right-to-left drawn caret': null,
  'controls/real-font caret clicks, single-line': null,
  'controls/real-font caret clicks, multi-line': null,
  'controls/real-font Down/Up caret movement, multi-line': null,
  'controls/real-font random edits, single-line': null,
  'controls/real-font random edits, multi-line': null,
  'controls/real-font late answers': null,
  'controls/real-font late hard-case reachability': null,
  "controls/real-font random comparison against Blood's own field": null,
  'tests/window/check.mjs': `${node} tests/window/check.mjs "$TMPDIR/window"`,
  'tests/window/check-focus/check.mjs': `${node} tests/window/check-focus/check.mjs "$TMPDIR/window-focus"`,
  'tests/window/ime-probe/check.mjs': `${node} tests/window/ime-probe/check.mjs "$TMPDIR/window-ime"`,
};
// Derive the remaining shard from the full inventory, so a newly added
// scenario runs by default. Every shard records its own real browser traces.
function split(inventory, ...shards) {
  const keys = new Set(Object.keys(inventory));
  for (const name of shards.flat()) if (!keys.delete(name)) throw Error(`unknown or repeated case ${name}`);
  return [[...keys], ...shards];
}
const [base, owners, stores] = split(events,
  ['twins', 'copies', 'tree', 'positional', 'reveal', 'unwind', 'unwind:clear', 'dispose', 'dispose:forward', 'dispose:reverse'],
  ['length-first', 'length-first:direct', 'parts', 'parts:reverse', 'parts:direct', 'property-order', 'slots']);
const [held, order, writes] = split(scenarios,
  ['overlap-order', 'merge', 'landing', 'turns', 'joined-waits', 'rates', 'rates-update', 'latest-effect'],
  ['same-path', 'same-write', 'signed', 'equal', 'mixed-text', 'duplicate', 'copies', 'row-birth']);
const replay = (file, cases) => `${engine}/effects/chromium.mjs >"$OUT/${file}.json" && ` +
  `${engine}/effects/native.mjs "$OUT/${file}.json" ${cases.join(' ')}`;
const actions = cases => `${engine}/actions/held/check.mjs ${cases.join(' ')}`;
export const groups = {
  reader: `${engine}/reader.mjs && ${engine}/host-errors.mjs && ${engine}/web-views.mjs && ` +
    '(cd frontend && node_modules/.bin/tsc --noEmit --types node --strict --skipLibCheck --allowImportingTsExtensions --target es2022 --module nodenext reader/read.ts)',
  // e9663577 is published and includes the approved Notes README and deletion
  // of REFUSALS.md. The earlier Notes-only history need not be available.
  'notes-byte': 'git diff --exit-code e9663577782dbbfdc87ea69396663f2eba9364cc -- examples/notes frontend/pins.json',
  record: 'NOTES_RECORDING="$OUT/recorded.txt" npm run record --prefix examples/notes && cmp examples/notes/recording.txt "$OUT/recorded.txt"',
  chromium: `${engine}/chromium-ax.mjs >"$OUT/ax.json" && ${replay('effects', base)}`,
  'chromium-owners': replay('owners', owners),
  'chromium-stores': replay('properties', stores),
  stores: `${engine}/effects/stores/run.mjs --main-ref "$RX_MAIN_REF" >"$OUT/store-trace.json" && ${engine}/effects/stores/native.mjs`,
  ops: `${node} --conditions=development tests/engine/operations.mjs --native`,
  admission: `${engine}/admission/chromium.mjs && ${engine}/admission/check.mjs`,
  forms: `${engine}/form-rules/check.mjs`,
  preedit: `${engine}/preedit/chromium.mjs >"$OUT/preedit.jsonl" && cmp tests/engine/preedit/chromium-known-difference.jsonl "$OUT/preedit.jsonl" && ` +
    `${engine}/preedit/native.mjs && ${node} scripts/build-app.mjs tests/engine/preedit/app.rx "$TMPDIR/preedit"`,
  held: actions(held),
  'held-order': actions(order),
  'held-writes': actions(writes),
  'drop-wait': `${actions(['--drop-wait'])} && ${actions(['--drop-second-wait'])}`,
  'focus-loop': `${engine}/gate/focus.mjs`,
  lists: `${node} tests/lists/check.mjs`,
  ui: `${node} tests/ui/check.mjs "$TMPDIR/ui" && ${node} tests/controls/check.mjs "$TMPDIR/controls"` +
    (process.platform === 'darwin' ? ` && ${Object.values(macOnlyUI).filter(Boolean).join(' && ')}` : ' --hostless'),
  tracker: `${node} scripts/check-tracker.mjs "$TMPDIR/tracker"`,
};
for (const name of ['m2', 'm3', 'm4', 'controls', '--mutation']) {
  groups[name] = `${engine}/hosted-presentation.mjs ${name}`;
}
for (const path of ['disk/check', 'actions/check', 'actions/questions', 'derived/check', 'mailbox/check']) {
  groups[path.replace('/', '-')] = `${engine}/${path}.mjs`;
}
for (const name of ['label-remount', 'label-cases', 'ax-cases', 'name-index']) {
  const fixture = `tests/engine/${name}`, trace = `"$OUT/${name}.json"`;
  groups[name] = `${engine}/notes.mjs controls ${fixture} >${trace} && ${engine}/native.mjs ${fixture}/app.rx ${trace} m3`;
}
groups['name-index'] += ` && ${engine}/name-index/ports.mjs`;
for (const entry of ['todo/todo.rx', 'notes/app.rx']) {
  const name = entry.split('/')[0], dir = `"$TMPDIR/${name}"`;
  groups[name] = `${node} scripts/build-app.mjs examples/${entry} ${dir} && HOME=${dir} ${dir}/app check --help`;
}
const frames = [
  'todo board board-identity groups warehouse',
  'narrow words truth numbers missing optional-callback',
  'drafts keys growth expansion projection style',
  'nested reads panels occurrences shelves',
  'sort-ties presentation-cycle fieldset legend observed',
  'style-words style-numbers optional indices style-scope',
  'values row-values sort tags maxima',
];
frames.forEach((cases, i) => { groups[`frame${i}`] = `${engine}/check.mjs --keep-going ${cases}`; });
mistakes.forEach(({group}, i) => {
  const command = `${engine}/gate/mutate.mjs ${i}`;
  if (group) {
    if (!Object.hasOwn(groups,group)) throw Error(`unknown mutation group ${group}`);
    groups[group] += ` && ${command}`;
  } else groups[`mistake-${i}`] = command;
});
