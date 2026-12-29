// Exercise the shared native window with a hand-authored app.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {build, checkSetup, packageFile, read, root, workspace} from '../../scripts/blood.mjs';

checkSetup();
if (!process.argv[2]) throw Error('usage: check.mjs OUT [--native-wake]');
const nativeWake = process.argv.includes('--native-wake');
const out = resolve(process.argv[2]);
if (existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty`);
workspace(out);
const app = join(out, 'apps/clots_app');
mkdirSync(app);
for (const file of ['fixture.blood', 'focus_tab.blood']) {
  writeFileSync(join(app, file), read(join(import.meta.dirname, file)));
}
const main = read(join(root, 'examples/window/main.blood')).replace('App.new()', 'App.new(0)');
const entry = '        clots.run_window(App.new(0), app_catalog())?';
assert.ok(main.includes(entry));
let pkg = packageFile('clots_app');
let checkNative = '';
if (nativeWake) {
  for (const file of ['wake.blood', 'wake.m']) {
    writeFileSync(join(app, file), read(join(import.meta.dirname, file)));
  }
  checkNative = `else if (std.sys.Env.var("CLOTS_TEST_NATIVE_WAKE") ?? "") == "1" {
            provide { std.sys.Threads.Live, clots.WindowWakeHost, WakeProbe } { native_wake_check()? }
        } `;
  pkg = pkg.replace('caps: [.Env, .Stdio]', 'caps: [.Env, .Stdio, .Scheduler]').replace(/\n}\s*$/, `
    ffi: .Some { value: Ffi {
        symbols: ["wake_probe_gate", "wake_probe_next"]
        macos: Link { c_sources: ["wake.m"], c_flags: ["-fobjc-arc"], frameworks: ["AppKit"] }
    } }
}
`);
}
writeFileSync(join(app, 'main.blood'), main.replace(entry,
  `        if (std.sys.Env.arg(0) ?? "") == "focus-tab" { focus_tab()? }
        else if (std.sys.Env.var("CLOTS_TEST_TEXTAREA") ?? "") == "yes" {
            clots.run_window(App.new(0), textarea_catalog())?
        } else if (std.sys.Env.var("CLOTS_TEST_CONTROLS") ?? "") == "yes" {
            clots.run_window(App.new(1), controls_catalog())?
        } ${checkNative}else {\n${entry}\n        }`));
writeFileSync(join(app, 'package.blood'), pkg);
const binary = join(out, 'app');
build(out, 'clots_app', binary);
const run = args => execFileSync(binary, args, {encoding: 'utf8'});
const help = run(['check', '--help']);
for (const term of ['settle', 'tree', 'press LABEL', 'UTF-8', 'docs/engine.md#writing-a-native-host']) assert.ok(help.includes(term));
console.log(run(['focus-tab']).trim());
for (const [w, h] of [[900, 600], [600, 400], [160, 120]]) {
  for (const theme of ['light', 'dark']) {
    const png = join(out, `${w}x${h}-${theme}.png`);
    const visible = run(['check', 'resize', w, h, 'theme', theme, 'focus', 'Type here',
      'type', 'hello', 'key', 'select-all', 'type', 'second', 'scroll', 20, 74, 48, 'png', png]);
    assert.match(visible, new RegExp(`^tree ${w}x${h} ${theme} focus=[1-9]`));
    assert.match(visible, /\tType here\tsecond\n/);
    assert.match(visible, /\tNested 3\t\n/);
    const image = readFileSync(png);
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(image.toString('ascii', 12, 16), 'IHDR');
    assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [w, h]);
  }
}
console.log('ready-made window: resize, theme, text entry, selection, nested scroll and PNG');
for (const theme of ['light', 'dark']) {
  const png = join(out, `textarea-${theme}.png`);
  const tree = execFileSync(binary, ['check', 'size', '190', '200', 'theme', theme,
    'focus', 'Type here', 'type', 'e\u0301👩‍💻', 'key', 'enter', 'type', 'soft wrapping across a narrow field with extra words',
    'select', '0', '3', 'key', 'cut', 'key', 'paste', 'key', 'undo', 'key', 'redo', 'select', '0', '3', 'png', png,
    'preedit', 'に', '3', '3', 'png', join(out, `textarea-ime-${theme}.png`),
    'preedit', '', '0', '0', 'commit', '日本'],
  {encoding: 'utf8', env: {...process.env, CLOTS_TEST_TEXTAREA: 'yes'}});
  assert.match(tree, /\tType here\t日本👩‍💻\\nsoft wrapping across a narrow field with extra words\n/);
}
console.log('multiline: controlled text, grapheme editing, selection, clipboard, undo/redo, composition and PNG');
for (const theme of ['light', 'dark']) {
  const png = join(out, `controls-${theme}.png`);
  const controls = (...args) => execFileSync(binary, ['check', 'size', '270', '220', 'theme', theme, ...args],
    {encoding: 'utf8', env: {...process.env, CLOTS_TEST_CONTROLS: 'yes'}});
  const typed = controls('press', 'Remember', 'focus', 'Type here', 'type', 'Example',
    'key', 'enter', 'hover', 'Save', 'png', png);
  assert.match(typed, /\tType here\tExample\n/);
  assert.match(typed, /\tRemember\t\n/);
  assert.match(typed, /\tUnavailable\t\n/);
  assert.match(controls('press', 'Save'), /\tType here\tsaved\n/);
  assert.match(controls('focus', 'Save', 'key', 'enter'), /\tType here\tsaved\n/);
  assert.match(controls('focus', 'Save', 'key', 'space'), /\tType here\tsaved\n/);
  assert.match(controls('focus', 'Type here', 'key', 'cmd-s'), /\tType here\tshortcut\n/);
}
console.log('native controls: controlled toggle, explicit click/Enter/Space activation, disabled state and command shortcut');
if (nativeWake) {
  const awakened = execFileSync(binary, ['check'], {encoding: 'utf8', env: {...process.env, CLOTS_TEST_NATIVE_WAKE: '1'}});
  assert.match(awakened, /\tType here\tready\n/);
  console.log('offscreen: a burst during initial emit delivers one reply without user input');
  execFileSync(binary, [], {env: {...process.env, CLOTS_TEST_NATIVE_WAKE: '1'}, timeout: 15000, stdio: 'inherit'});
  console.log('native window: idle wake burst coalesced; reply while typing; idle appearance and wake after close');
}
