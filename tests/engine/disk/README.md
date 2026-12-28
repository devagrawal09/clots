# Notes: native disk integration

From the repository root:

```sh
# Set these for the pinned Blood used by scripts/build-app.mjs.
export BLOOD_BIN=/path/to/blood BLOOD_SRC=/path/to/blood-source
# Run scripts/setup.sh if the pinned frontend dependencies are not installed.
node --conditions=browser tests/engine/disk/check.mjs
```

Run as a non-root POSIX user. The runner builds the **unchanged**
`examples/notes/app.rx`, its real `host.blood`, and test entry points in a
temporary workspace. It starts a real generated host mailbox in every test
process. Each notebook uses an isolated `HOME` with a test marker checked by
the Blood entry point before the worker starts. A process restart reuses only
that scenario's temporary `HOME`, not the old worker or app. The build does not
change `HOME`; it, its cache, and all temporary homes are removed at the end.

There are two complementary paths:

- Typed jobs through the generated mailbox check exact replies, counters,
  process restart, all mutations, version 1 migration, read-only failures,
  damaged files and stale atomic-write temps. They also check two successive
  saves, queue ordering, and shutdown drain without reading replies.
- The same generated `MailboxWindow` drives a real retained `clots.Loop`
  with host handle zero, so Linux needs no native window surface. Real editor
  and activation events exercise create/save/pin/delete/folder actions and
  retry. Assertions check focus after create, draft retention, optimistic
  pin/delete and rollback on failed writes, the large edit at both sizes,
  and saving empty strings with no final settle.

For read-only failures the test independently checks that its process cannot
write to the directory, then compares `notes.json` byte for byte. The
sandbox-like temporary HOME here is a test convention, not a filesystem
isolation mechanism. No power loss, late directory-sync error, real window
surface, or out-of-order host reply is simulated.
