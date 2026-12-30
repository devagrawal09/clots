# Native Notebook

A native RX example with controlled title/body editors, folder and note
selection, search, pinning and typed persistence. Build with the pinned
Blood toolchain:

```sh
node scripts/build-app.mjs examples/notes/app.rx OUT
OUT/app
```

For a safe test use an isolated HOME. The real typed host stores notes
under `Library/Application Support/Clots Notes/notes.json`. The native
workflow runner creates and removes its own synthetic homes.

```sh
node --conditions=browser examples/notes/check.mjs
node tests/native-stream-cli/check-build.mjs notes
```

Actual native workflow: search/folder/selection, controlled title/body
editing with a draft across note switches, held save optimistic preview
and independent newer draft, revisiting the held note, captured old title
written to real disk without the newer draft, subsequent save, pinning,
folder/note creation, cancel/confirmed deletion, save failure/retry and
fresh-process reopen. A separately isolated corrupt load fails, then
retry restores the exact expected bytes. The runner checks final version,
monotonic counters and concrete persisted note content. Actual public
build and binary `check --help` with isolated HOME exited 0, no real OS
window or offscreen drawing claim; headless native Loop proof is separate.

Pinned release workflow receipt SHA-256:
`35de408d4def2da36734ddf4376ab1a8bfbba87e7958342b1c8530eeb48b7c65`.
Public build/help receipt:
`31497379383202ae2232590b2dac069692c01b30c21461f1867e1d5ed4824ea1`.
Two initial test-only compiler refusals (checked UTF-8 read failure and
moved home path) preserved:
`2be1243f53812aee9f8c77b6f3226f424fe984e635e4ed9aa9c83a8819e181e2`,
`d6b76e12a3491c33a6b6263a854249ef206163c4fb8e540ac89389702970f2bc`.
Only the test declarations/home ownership changed, no weakened oracle or
production change in those corrections. No arbitrary concurrency, crash
safety, operating system display or external network claim.
