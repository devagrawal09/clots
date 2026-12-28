// After sourcing BLOOD_BIN/BLOOD_SRC and running scripts/setup.sh:
//    node --conditions=browser tests/engine/disk/check.mjs
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  accessSync, chmodSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync,
  readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, root, workspace, writeHost} from '../../../scripts/blood.mjs';

const name = 'clots_app';
const fileOf = home => join(home, 'Library', 'Application Support', 'Clots Notes', 'notes.json');
const bookOf = home => JSON.parse(readFileSync(fileOf(home), 'utf8'));
const dirOf = home => resolve(fileOf(home), '..');
const noteIn = (book, id) => book.notes.find(n => n.id === id);
const folders = [{id: 1, name: 'Inbox'}, {id: 2, name: 'Ideas'}];
const empty = (id, folderId, updated) => ({id, folderId, title: '', body: '', pinned: false, updated});
const seedV1 = {
  version: 1,
  notes: [
    {id: 47, folderId: 2, title: 'Garden 🌱 "plans"', body: 'A first line\n"second"\n', pinned: false, updated: 9},
    {id: 12, folderId: 1, title: 'Other 🦊', body: '✨\n\nLast line', pinned: true, updated: 27},
  ],
};
const stageBook = (home, bytes) => {
  mkdirSync(dirOf(home), {recursive: true});
  writeFileSync(fileOf(home), bytes);
};
const ok = (row, expected) => {
  assert.equal(row[1], true, `request ${row[0]}: ${JSON.stringify(row[2])}`);
  if (expected !== undefined) assert.deepEqual(row[2], expected);
  return row[2];
};
const err = (row, expected) => {
  assert.equal(row[1], false, `request ${row[0]} should fail`);
  assert.match(row[2], expected);
};
function readOnly(home, check) {
  const dir = dirOf(home);
  const before = readFileSync(fileOf(home));
  chmodSync(dir, 0o500);
  try {
    assert.throws(() => accessSync(dir, constants.W_OK), {code: 'EACCES'});
    check();
    assert.deepEqual(readFileSync(fileOf(home)), before, 'failed writes must preserve exact bytes');
  } finally {
    chmodSync(dir, 0o700);
  }
}

export function checkDisk(binary, runDir) {
  const cases = [];
  const tempHome = label => {
    const home = mkdtempSync(join(runDir, `${label}-`));
    writeFileSync(join(home, '.clots-disk-test'), 'temporary test home');
    return home;
  };
  function run(home, mode, args) {
    assert.ok(home.startsWith(`${runDir}/`));
    const r = spawnSync(binary, [home, mode, ...args.map(String)], {
      cwd: home, env: {...process.env, HOME: home, USERPROFILE: home}, encoding: 'utf8',
      maxBuffer: 2 * 1024 * 1024, timeout: 30_000,
    });
    if (r.error) throw r.error;
    const ops = args.map(a => typeof a === 'string' && a.length > 120 ? `<${Buffer.byteLength(a)} bytes>` : a);
    assert.equal(r.status, 0, `${mode} ${JSON.stringify(ops)}: ${r.signal ?? ''}\n${r.stderr}\n${r.stdout.slice(-3000)}`);
    return r.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  }
  function request(home, ...ops) {
    const replies = run(home, 'await', ops.flat());
    assert.deepEqual(replies.map(r => r[0]), ops.map((_, i) => i+1));
    return replies;
  }
  const verify = (label, check) => { check(); cases.push(label); console.log(`ok: ${label}`); };

  verify('durable folder, create/save/pin/delete and monotonic IDs after process restart', () => {
    const home = tempHome('restart');
    const initial = ok(request(home, ['load'])[0]);
    assert.equal(existsSync(fileOf(home)), false, 'loading the samples must not create a file');
    assert.deepEqual(initial.folders, folders);
    const next = Math.max(...initial.notes.map(n => n.id)) + 1;
    const clock = Math.max(...initial.notes.map(n => n.updated));
    const title = 'Saved “title” 🪴', body = 'Line 1\nLine 2: "quoted"\n';
    const newFolder = {id: 3, name: 'Archive 🌿'};
    const replies = request(home, ['folder', ' Archive 🌿 '], ['create', 3], ['save', next, title, body],
      ['pin', next], ['create', 3], ['delete', next+1]);
    ok(replies[0], newFolder);
    ok(replies[1], empty(next, 3, clock+1));
    ok(replies[2], clock+2);
    ok(replies[3], null);
    ok(replies[4], empty(next+1, 3, clock+3));
    ok(replies[5], null);
    const saved = {...empty(next, 3, clock+2), title, body, pinned: true};
    const expected = {folders: [...folders, newFolder], notes: [...initial.notes, saved]};
    ok(request(home, ['load'])[0], expected);
    assert.deepEqual(bookOf(home), {...expected, version: 2, nextNoteId: next+2, nextFolderId: 4, clock: clock+3});
    const after = request(home, ['create', 3], ['save', next+1, 'late edit', 'must not resurrect'], ['load']);
    ok(after[0], empty(next+2, 3, clock+4));
    err(after[1], /That note does not exist/);
    ok(after[2], {...expected, notes: [...expected.notes, after[0][2]]});
  });

  verify('read-only save, pin, delete and both creates fail without altering bytes', () => {
    const home = tempHome('readonly');
    ok(request(home, ['save', 11, 'Saved', 'Before'])[0]);
    const before = ok(request(home, ['load'])[0]);
    readOnly(home, () => {
      const replies = request(home, ['save', 11, 'Unsaved', 'After'], ['pin', 11], ['delete', 11],
        ['create', 1], ['folder', 'Failed folder'], ['load']);
      for (const reply of replies.slice(0, 5)) err(reply, /Cannot save the notes file/);
      ok(replies[5], before);
    });
    ok(request(home, ['load'])[0], before);
  });

  verify('version 1 stays byte-identical until a successful write upgrades it', () => {
    const home = tempHome('v1');
    const original = Buffer.from(JSON.stringify(seedV1, null, 3) + '\n\n');
    stageBook(home, original);
    ok(request(home, ['load'])[0], {folders, notes: seedV1.notes});
    assert.deepEqual(readFileSync(fileOf(home)), original);
    readOnly(home, () => err(request(home, ['pin', 47])[0], /Cannot save the notes file/));
    assert.deepEqual(readFileSync(fileOf(home)), original);
    ok(request(home, ['pin', 47])[0], null);
    const notes = seedV1.notes.map(n => n.id === 47 ? {...n, pinned: true} : n);
    assert.deepEqual(bookOf(home), {version: 2, folders, notes, nextFolderId: 3, nextNoteId: 48, clock: 27});
    ok(request(home, ['load'])[0], {folders, notes});
  });

  verify('corrupt v1/v2 loads and mutations fail; a valid stale temp is ignored', () => {
    for (const version of [1, 2]) {
      const home = tempHome(`damaged-v${version}`);
      const corrupt = Buffer.from(JSON.stringify({version, notes: [{id: 11, missingFields: true}]}) + '\n');
      stageBook(home, corrupt);
      const stale = join(dirOf(home), '.notes.json.blood-tmp-99999-1');
      const scratch = Buffer.from(JSON.stringify(seedV1));
      writeFileSync(stale, scratch);
      const replies = request(home, ['load'], ['save', 11, '', ''], ['pin', 11], ['delete', 11],
        ['create', 1], ['folder', 'Must not replace']);
      for (const reply of replies) err(reply, /The notes file is damaged/);
      assert.deepEqual(readFileSync(fileOf(home)), corrupt);
      assert.deepEqual(readFileSync(stale), scratch);
    }
    const fresh = tempHome('stale-only');
    mkdirSync(dirOf(fresh), {recursive: true});
    const stale = join(dirOf(fresh), '.notes.json.blood-tmp-99999-1');
    writeFileSync(stale, JSON.stringify(seedV1));
    assert.equal(noteIn(ok(request(fresh, ['load'])[0]), 11)?.title, 'Packing list');
    assert.equal(existsSync(fileOf(fresh)), false);
  });

  verify('damage between load and save in the same mailbox survives save failure and retry', () => {
    const home = tempHome('damage-after-load');
    ok(request(home, ['save', 11, 'Saved', 'Before'])[0]);
    const damage = '{"version":2,"folders": [👎\n';
    const replies = run(home, 'await', ['load', 'damage', damage, 'save', 11, 'Unsaved', 'After', 'load']);
    assert.deepEqual(replies.map(r => r[0]), [1, 2, 3]);
    assert.equal(noteIn(ok(replies[0]), 11)?.title, 'Saved');
    err(replies[1], /The notes file is damaged/);
    err(replies[2], /The notes file is damaged/);
    assert.deepEqual(readFileSync(fileOf(home)), Buffer.from(damage));
  });

  verify('65,108-byte body, newest of two serial saves, and delete after queued save', () => {
    const home = tempHome('large');
    const body = '🌿\n'.repeat(13_021) + 'end';
    assert.equal(Buffer.byteLength(body), 65_108);
    const replies = request(home, ['save', 11, 'Long version', body], ['save', 11, 'Newest edit', body]);
    assert.ok(ok(replies[1]) > ok(replies[0]));
    const row = noteIn(ok(request(home, ['load'])[0]), 11);
    assert.deepEqual({title: row.title, body: row.body}, {title: 'Newest edit', body});
    assert.deepEqual(run(home, 'drain', ['save', 11, 'Must be deleted', body, 'delete', 11]), []);
    assert.equal(noteIn(ok(request(home, ['load'])[0]), 11), undefined);
  });

  verify('queued empty title and body save on shutdown without awaiting a reply', () => {
    const home = tempHome('empty');
    const updated = ok(request(home, ['save', 11, 'Nonempty', 'Clear me'])[0]);
    assert.deepEqual(run(home, 'drain', ['save', 11, '', '']), []);
    assert.deepEqual(noteIn(ok(request(home, ['load'])[0]), 11), empty(11, 1, updated+1));
  });

  const control = (frame, name) => {
    const matches = frame.controls.filter(c => c.name === name || c.address === name);
    assert.equal(matches.length, 1, `missing/ambiguous ${JSON.stringify(name)}: ${JSON.stringify(frame.controls)}`);
    return matches[0];
  };
  const starts = (frame, prefix) => {
    const matches = frame.controls.filter(c => c.kind === 'button' && c.name.startsWith(prefix));
    assert.equal(matches.length, 1, `missing/ambiguous ${JSON.stringify(prefix)}: ${JSON.stringify(frame.controls)}`);
    return matches[0].name;
  };
  const ui = (home, ...ops) => run(home, 'ui', [900, 600, ...ops]);
  const title = 'field:2', body = 'field:3', folderName = 'field:0';
  const pinOf = (frame, label) => {
    const note = control(frame, label);
    const checkbox = frame.controls[frame.controls.indexOf(note)+1];
    assert.equal(checkbox?.kind, 'checkbox');
    return checkbox;
  };
  verify('retained Notes Loop creates a folder and note, saves, pins, and deletes after restart', () => {
    const home = tempHome('ui-restart');
    const [created, saved, pinned] = ui(home, 'settle',
      'input', folderName, 'UI Archive', 'press', 'Add', 'settle',
      'press', 'New note', 'settle', 'tree',
      'input', title, 'UI written', 'input', body, 'Body in UI\nSecond line',
      'press', 'Save', 'settle', 'tree', 'press', 'checkbox:0', 'settle', 'tree');
    assert.equal(control(created, title).value, '');
    assert.equal(control(created, body).value, '');
    assert.equal(created.focus, title);
    assert.ok(saved.texts.includes('Saved'));
    assert.equal(control(pinned, 'checkbox:0').checked, true);
    const disk = bookOf(home);
    const folder = disk.folders.find(f => f.name === 'UI Archive');
    assert.ok(folder);
    const row = disk.notes.find(n => n.folderId === folder.id);
    assert.ok(row);
    assert.deepEqual([row.title, row.body, row.pinned], ['UI written', 'Body in UI\nSecond line', true]);
    // The persisted sidebar label (with count) and note label (with preview)
    // must still address the same controls in a new process.
    const folderLabel = starts(pinned, 'UI Archive');
    const noteLabel = starts(pinned, 'UI written');
    const [opened, removed] = ui(home, 'settle', 'press', folderLabel, 'press', noteLabel, 'tree',
      'press', 'Delete', 'press', 'Confirm delete', 'settle', 'tree');
    assert.equal(control(opened, title).value, row.title);
    assert.equal(control(opened, body).value, row.body);
    assert.ok(removed.texts.includes('This folder is empty.'));
    assert.equal(noteIn(ok(request(home, ['load'])[0]), row.id), undefined);
  });
  verify('retained Notes Loop preserves the failed draft and rolls back failed pin/delete', () => {
    const home = tempHome('ui-readonly');
    ok(request(home, ['save', 11, 'Disk original', ''])[0]);
    readOnly(home, () => {
      const [initial] = ui(home, 'settle', 'tree');
      const pin = pinOf(initial, 'Disk original').address;
      const [save, pinPending, pinned, deletePending, deletion, create, folder] = ui(home, 'settle',
        'press', 'Disk original', 'input', title, 'Unsaved local title', 'input', body, 'Unsaved local body',
        'press', 'Save', 'settle', 'tree',
        'press', pin, 'tree', 'settle', 'tree',
        'press', 'Delete', 'press', 'Confirm delete', 'tree', 'settle', 'tree',
        'press', 'New note', 'settle', 'tree',
        'input', folderName, 'Must not appear', 'press', 'Add', 'settle', 'tree');
      assert.ok(save.texts.includes('Could not save. Your draft is still here.'));
      assert.equal(control(save, title).value, 'Unsaved local title');
      assert.equal(control(save, body).value, 'Unsaved local body');
      assert.equal(pinOf(pinPending, 'Disk original').checked, true);
      assert.equal(pinOf(pinned, 'Disk original').checked, false);
      assert.ok(pinned.texts.includes('Could not change the pin.'));
      assert.ok(!deletePending.controls.some(c => c.name === 'Disk original'));
      assert.equal(pinOf(deletion, 'Disk original').checked, false);
      assert.ok(deletion.texts.includes('Could not delete the note.'));
      assert.equal(control(deletion, title).value, 'Unsaved local title');
      assert.ok(create.texts.includes('Could not create the note.'));
      assert.ok(!create.controls.some(c => c.name === 'Untitled'));
      assert.ok(folder.texts.includes('Could not create the folder.'));
      assert.ok(!folder.controls.some(c => c.name.startsWith('Must not appear')));
    });
  });
  verify('retained Notes Loop Retry leaves damaged bytes untouched', () => {
    const home = tempHome('ui-retry');
    const damage = Buffer.from('{"version":2,"notes":]\n');
    stageBook(home, damage);
    const [first, retry] = ui(home, 'settle', 'tree', 'press', 'Retry', 'settle', 'tree');
    for (const frame of [first, retry]) {
      assert.ok(frame.texts.includes('Could not load notes.'));
      assert.equal(control(frame, 'Retry').disabled, false);
    }
    assert.deepEqual(readFileSync(fileOf(home)), damage);
  });
  verify('retained Notes Loop round-trips a 65,108-byte Body at both sizes and drains an empty edit on exit', () => {
    const home = tempHome('ui-large-and-empty');
    ok(request(home, ['save', 11, 'Clear this', ''])[0]);
    let label = 'Clear this';
    for (const [w, h, tail] of [[600, 400, 'one'], [900, 600, 'two']]) {
      const text = '🌿\n'.repeat(13_021) + tail;
      assert.equal(Buffer.byteLength(text), 65_108);
      const [edited] = run(home, 'ui', [w, h, 'settle', 'press', label,
        'input', body, text, 'press', 'Save', 'settle', 'tree']);
      assert.ok(edited.texts.includes('Saved'));
      assert.equal(noteIn(bookOf(home), 11).body, text);
      label = starts(edited, 'Clear this');
      const [opened] = run(home, 'ui', [w, h, 'settle', 'press', label, 'tree']);
      assert.equal(control(opened, body).value, text);
    }
    assert.deepEqual(ui(home, 'settle', 'press', label,
      'input', title, '', 'input', body, '', 'press', 'Save'), []);
    const row = noteIn(ok(request(home, ['load'])[0]), 11);
    assert.equal(row.title, '');
    assert.equal(row.body, '');
  });
  return cases;
}

export async function check() {
  assert.ok(process.getuid && process.getuid() !== 0, 'run as a non-root POSIX user to verify the permission failure');
  checkSetup();
  const runDir = mkdtempSync(join(tmpdir(), 'clots-disk-'));
  const out = join(runDir, 'build'), binary = join(out, 'disk-probe');
  const oldCache = process.env.XDG_CACHE_HOME;
  try {
    // Build normally (do not change HOME): only subprocesses running Notes
    // get a staged HOME. Keep compiler cache/DB and app data in this temp tree.
    process.env.XDG_CACHE_HOME = join(runDir, 'cache');
    const entry = join(root, 'examples/notes/app.rx');
    const {code, hosts} = await generate(entry);
    workspace(out);
    const app = join(out, 'apps', name);
    mkdirSync(app);
    writeHost(app, entry, hosts);
    writeFileSync(join(app, 'package.blood'), packageFile(name, true));
    writeFileSync(join(app, 'generated.blood'), code);
    for (const file of ['main.blood', 'ui.blood']) copyFileSync(join(import.meta.dirname, file), join(app, file));
    build(out, name, binary);
    return checkDisk(binary, runDir);
  } finally {
    if (oldCache === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = oldCache;
    rmSync(runDir, {recursive: true, force: true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) await check();
