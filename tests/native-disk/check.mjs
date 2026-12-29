// After sourcing BLOOD_BIN/BLOOD_SRC and running scripts/setup.sh:
//    node tests/native-disk/check.mjs
import assert from 'node:assert/strict';
import {checkNotebookModel,checkNotebookMutation} from './model.mjs';
import {spawnSync} from 'node:child_process';
import {
  accessSync, chmodSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync,
  readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {build, checkSetup, generate, packageFile, root, workspace, writeHost} from '../../scripts/blood.mjs';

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

export function checkDisk(binary, runDir, {mutant=false}={}) {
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

  if(mutant) {
    checkNotebookMutation({verify,tempHome,stageBook,fileOf,request});
    return cases;
  }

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

  checkNotebookModel({verify,tempHome,stageBook,fileOf,request});
  return cases;
}

export async function check({mutant=false}={}) {
  assert.ok(process.getuid && process.getuid() !== 0, 'run as a non-root POSIX user to verify the permission failure');
  checkSetup();
  const runDir = mkdtempSync(join(tmpdir(), 'clots-disk-'));
  const out = join(runDir, 'build'), binary = join(out, 'disk-probe');
  const oldCache = process.env.XDG_CACHE_HOME;
  try {
    // Build normally (do not change HOME): only subprocesses running Notes
    // get a staged HOME. Keep compiler cache/DB and app data in this temp tree.
    process.env.XDG_CACHE_HOME = join(runDir, 'cache');
    const entry = join(import.meta.dirname, 'app.rx');
    const {code, hosts} = await generate(entry);
    workspace(out);
    const app = join(out, 'apps', name);
    mkdirSync(app);
    writeHost(app, join(root, 'examples/notes/app.rx'), hosts);
    if(mutant) {
      const staged=join(app,'host.blood');
      const original=readFileSync(staged,'utf8');
      const target='    book.clock += 1\n    book.notes[index].title = title.clone()';
      assert.equal(original.split(target).length,2,'mutation target must match exactly once');
      const mutated=original.replace(target,'    book.notes[index].title = title.clone()');
      assert.notEqual(mutated,original);
      writeFileSync(staged,mutated);
      assert.equal(readFileSync(join(root,'examples/notes/host.blood'),'utf8'),original,
        'production host must be untouched');
      console.log('MUTATION staged: omit Host.saveNote clock increment only');
    }
    writeFileSync(join(app, 'package.blood'), packageFile(name, true));
    writeFileSync(join(app, 'generated.blood'), code);
    copyFileSync(join(import.meta.dirname, 'main.blood'), join(app, 'main.blood'));
    build(out, name, binary);
    return checkDisk(binary, runDir, {mutant});
  } finally {
    if (oldCache === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = oldCache;
    rmSync(runDir, {recursive: true, force: true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  assert.ok(process.argv.length===2 || (process.argv.length===3&&process.argv[2]==='--mutant-save-clock'),
    'usage: check.mjs [--mutant-save-clock]');
  await check({mutant:process.argv[2]==='--mutant-save-clock'});
}
