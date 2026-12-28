# Engine acceptance gate

Use a clean checkout with history through `e9663577` (the published Notes and RX
pin baseline). From the repo root, install Node 22.18+ and [Blood 0.0.25](../../../README.md)
with `BLOOD_SRC` and `BLOOD_BIN` set to absolute paths. Then:

```sh
sh scripts/setup.sh
npm ci --prefix tests/engine
npm ci --prefix examples/notes
```

Set `CHROMIUM` to the absolute path of **Chrome for Testing headless shell
161.0.8219.4**, the version in the recordings, not Playwright's default. The
[Chrome for Testing downloads](https://googlechromelabs.github.io/chrome-for-testing/known-good-versions-with-downloads.json)
list it by version and platform. Set `RX_MAIN_REF` to the absolute path of
the `ref` directory from [the corrected RX runtime](../effects/stores/README.md)
(`00d07749677398fa3ca0178d0d86c01c08e9c033`). Only `stores` uses it. Do not
replace the production pin.

**Linux, four isolated lanes:** `node tests/engine/gate/run.mjs --jobs 4`

**macOS, serial:** `node tests/engine/gate/run.mjs`

`node tests/engine/gate/run.mjs --list` prints the executable [49-group
manifest](manifest.mjs). Pass group names instead to run a subset, e.g.
`node tests/engine/gate/run.mjs forms held mistake-11`. The last group requires
`chromium`, which is added automatically. Each run prints a new `build/engine-gate-*`
directory with logs and traces. To resume an interrupted command, add
`--resume engine-gate-XXXXXX` after the job count, using the printed directory
name and the same checkout, tools and groups. Otherwise no results are reused.
Each lane has a private cache, each group its own temp directory, each Blood build its own workspace
and database. The runner deletes build workspaces and caches at the end.
Do not combine parallel lanes with a shared build lock.

- `frame0`–`frame6` compare against Solid's universal renderer. `record` compares
  fresh Chromium output byte-for-byte with Notes. The hosted checks replay
  [Solid traces](../notes.md) in both themes. `chromium` checks accessibility
  names and replays fresh effect traces. `forms` and `held` record and replay
  their own cases; `stores` verifies its saved reference before native replay.
- `preedit` checks the [accepted difference](../preedit/README.md) separately
  on each platform. It **does not count as a Solid match**.
- `mistake-0`–`mistake-11` apply [one edit](mistakes.json) per temporary copy
  and require the exact expected failure. `drop-wait` and `--mutation` cover
  a lost wait and a stale palette. See [mutation checks](../mutations.md).
- No group requires a visible window. Only `focus-loop` has a Linux-only path:
  in its temporary build it skips the surface-open guard and supplies a synthetic
  wake host. On Mac it uses the unmodified native offscreen surface. Real Mac
  window/wake checks (`node tests/window/check.mjs OUT --native-wake`) and
  the [manual IME check](../preedit/README.md) are **additional**, not in 49.

See [element and handler boundaries](skips.md) for omissions, reasons and coverage.
