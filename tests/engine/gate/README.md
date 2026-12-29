> Historical browser-differential gate. The native-elements branch replaces the UI contract;
> this manifest is not its acceptance test. Run the native contract checks documented in
> [the engine](../../../docs/engine.md#checks) instead. Existing HTML fixtures are not admitted.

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

`node tests/engine/gate/run.mjs --list` prints the executable [53-group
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
  names and replays seven fresh effect traces. `chromium-owners` (ten) and
  `chromium-stores` (seven) cover the rest, each from its own fresh capture.
  `held` (nine), `held-order` (eight) and `held-writes` (eight) split the
  original held suite. `--list` prints every case for all six groups. Each
  group can run or resume independently. The name-index fixture checks renamed fields,
  moved keyed instances, multiple local name sites, and removed/recreated ports. `forms` records its own cases; `stores` verifies its saved reference before native replay.
- `ui` runs both direct library suites in separate build directories.
  `tests/ui` checks retained frames, input and recovery; `tests/controls` checks
  form routing (including a submit button with its own binding), editor and IME
  behavior, late echoes, and 200 seeds of randomized editing. Linux uses
  `--hostless`, which omits the font-backed offscreen checks only. Mac also
  runs those checks with its offscreen surface, plus `tests/window/check.mjs`
  (including PNG comparisons), `tests/window/check-focus/check.mjs`, and
  `tests/window/ime-probe/check.mjs`. Linux reports these Mac-only checks by name.
- `preedit` checks the [accepted difference](../preedit/README.md) separately
  on each platform. It **does not count as a Solid match**.
- `mistake-0`–`mistake-11` apply [one edit](mistakes.json) per temporary copy
  and require the exact expected failure. `drop-wait` and `--mutation` cover
  lost waits (both, then just the second) and a stale palette. `forms` also plants a reset group shared
  across component instances and checks that the other instance's rejected
  draft is incorrectly reset. `chromium-owners` drops recursive key matching and
  must lose the edited child at the first parent reversal. See [mutation checks](../mutations.md).
- No group requires a visible window. `focus-loop` also has a Linux-only path:
  in its temporary build it skips the surface-open guard and supplies a synthetic
  wake host. On Mac it uses the unmodified native offscreen surface. Real Mac
  window/wake checks (`node tests/window/check.mjs OUT --native-wake`) and
  the [manual IME check](../preedit/README.md) are **additional**, not in 53.
  `focus-loop` covers the hosted focus follow-up cases in
  `tests/engine/mailbox/followups.mjs`; that standalone surface runner is not an
  extra gate group.

See [element and handler boundaries](skips.md) for omissions, reasons and coverage.
