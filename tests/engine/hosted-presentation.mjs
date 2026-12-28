// Run with BLOOD_SRC and BLOOD_BIN set:
// node --conditions=browser tests/engine/hosted-presentation.mjs [m2|m3|m4|controls|--mutation]
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {generate} from '../../scripts/blood.mjs';
import {decodePalettes} from './check.mjs';
import {buildNative, compareReplay, runNative} from './native.mjs';
import {controlsOracle, notesOracles} from './notes.mjs';

const notesDir = resolve(import.meta.dirname, '../../examples/notes');
const controlsDir = join(import.meta.dirname, 'controls');
const choices = ['m2', 'm3', 'm4', 'controls'];
const [which, ...extra] = process.argv.slice(2);
const mutation = which === '--mutation';
assert.ok(!extra.length && (!which || mutation || choices.includes(which)),
  'usage: hosted-presentation.mjs [m2|m3|m4|controls|--mutation]');

for (const name of mutation ? ['m2'] : which ? [which] : choices) {
  const dir = name === 'controls' ? controlsDir : notesDir;
  const entry = join(dir, 'app.rx');
  const solid = async presentation => (name === 'controls'
    ? await controlsOracle(dir, presentation)
    : await notesOracles(dir, [name], presentation)).suites[0];
  const original = await solid();
  const program = await generate(entry);
  if (mutation) {
    // Keep the published dark flag and the palette probe correct, but make
    // the generated style calculation use stale light colors for dark mode.
    const needle = 'let dark = ui.Theme.dark()';
    assert.equal(program.code.split(needle).length, 2, 'style mutation did not find its one target');
    program.code = program.code.replace(needle, 'let dark = ui.Theme.light()');
  }
  const out = mkdtempSync(join(tmpdir(), 'clots-hosted-presentation-'));
  try {
    const binary = buildNative(program, original.events, entry, out);
    const result = runNative(binary, ['palette']);
    assert.equal(result.status, 0, result.stderr);
    const [light, dark] = decodePalettes(result.stdout);
    assert.notDeepEqual(light, dark, 'the palettes must distinguish the two runs');
    for (const [mode, palette] of Object.entries({light, dark})) {
      const suite = await solid({palette, dark: mode === 'dark'});
      assert.deepEqual(suite.events, original.events, `${name} ${mode}: event provenance`);
      assert.deepEqual(suite.frames.map(({styles, dark, ...frame}) => frame), original.frames,
        `${name} ${mode}: non-presentation Solid recording`);
      if (mutation && mode === 'dark') {
        assert.throws(() => compareReplay(binary, suite, entry, mode), {
          code: 'ERR_ASSERTION', message: /dark frame 0 .* \(style 0\)/,
        }, 'the oracle missed stale light colors in a dark frame');
        console.log(`${name} dark: caught stale theme at mount (style 0)`);
      } else {
        const actual = compareReplay(binary, suite, entry, mode);
        const styles = suite.frames.reduce((sum, frame) => sum + frame.styles.length, 0);
        if (name !== 'controls') assert.ok(styles > 0, 'Notes must exercise authored styles');
        console.log(`${name} ${mode}: ${actual.length} frames, ${styles} styled nodes match Solid`);
      }
    }
  } finally {
    rmSync(out, {recursive: true, force: true});
  }
}
