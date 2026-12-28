# RX store inputs on Solid 2.0.6

Run from the checkout after `scripts/setup.sh`,
`npm ci --prefix tests/engine`, and `npm ci --prefix examples/notes`:

```sh
CHROMIUM=/path/to/chrome-headless-shell \
  node --conditions=browser tests/engine/effects/stores/run.mjs > store-effects.json
```

Run `node --conditions=browser tests/engine/effects/stores/native.mjs` with Blood configured to compare the 38 native-compatible frames to `reference.json`.
The browser command uses the entire pin `00d07749677398fa3ca0178d0d86c01c08e9c033`
and compares the same frames with that existing recording. The recording's
metadata still describes its original run: the `fdbcad92` compiler with
just the `00d07749` runtime substituted, using Solid `2.0.6` on Chromium
`161.0.8219.4`. No frame data was replaced for the pin update.

The drivers reuse the Notes web and engine universal builders, not a
hand-written Solid app. They run the unmodified fixtures and then compile
temporary copies that activate the `// oracle-log:` RX calls. The staging
harness exposes the runtime's existing `log()` buffer. Both runs must render
the same values and journals; the Chromium checks also match each independent
log call to its rendered journal and expected input value.

Each trace has positional `mount` and `click` events, `nativeLeaves`, DOM
outputs, independent RX logs, and a list of Chromium/universal discrepancies.
Use `runs[variant=main].suites[].chromium` for native expectations. The old
pin's run can be reproduced using the previous script from before the pin
update; its frames show the compatibility bug, not native expectations.
`minimal.rx`, `matrix.rx`, and `computed.rx` generate natively.
`drafts.rx` deliberately uses actual JS draft `push`/`pop`, not native
operations; its trace has `nativeCompatible: false`. `matrix.rx` covers the
comparison-friendly append-by-index and slice removal forms.

## Changed frames from the old pin

Frame numbers are zero-based. Chromium and universal agreed, and the new
compiler plus runtime produced no additional changes beyond the previously
tested runtime replacement.

| Fixture | Frames differing from `fdbcad92` | New effect applies, or stops applying |
|---|---|---|
| `minimal` | 1 | `whole` now records the field edit. |
| `matrix` | 1–24 | `list` applies on 1–7; `book` on 10–21; `child` additionally applies on 15–19. Other differences are the accumulated journal, including equal/no-op steps. |
| `drafts` | 1–6 | `list` applies on 1–2, `book` on 3–6, `child` on 5–6. |
| `computed` | 10 | `filterMemo` and `filterInline` stop applying on a swap with equal full output. |

These 32 differences are expected effect fixes, not new expected app behavior.

## Observed rules

| Input and operation | Pinned runtime | RX main runtime |
|---|---|---|
| `effect (bag)` / `effect (book)`, field or item write, append/remove, unequal whole replacement | Mount only | Re-runs on the unequal snapshot |
| `effect (book.child)`, edits below the child value | No apply | Re-runs on the unequal snapshot |
| `effect (book.child)`, unequal replacement of that child or its ancestor | Applies | Applies |
| Equal whole, child or item replacement | No apply | No apply |
| `effect (bag[0].n)`, scalar changes | Applies | Applies |
| `effect (shown)` with `shown = bag.filter(...)`, or inline filter | Same rule below | Same rule below |
| Mapped fresh records, equation or inline | Same rule below | Same rule below |

The old runtime tries to identify stores using `$TARGET`. Ordinary Solid
2.0.6 stores don't answer it, so the runtime skips its deep snapshot and
sees unchanged root proxy identity. Main's `isStore` recognizes real stores
using `$PROXY === value` and no `$RECORD`. It reads and copies the store
during effect compute, then compares snapshots by content (EF-2). Applied
to the minimal click, the DOM value is `2` in both cases, but the old journal
and log stop at `1`; main records `1`, then `2`.

`filter` returns a plain array containing row proxies, not a store. Neither
runtime snapshots those proxies recursively through that array. Editing
an existing selected proxy doesn't by itself apply the effect, even when
a predicate field changes but keeps the same membership. An unequal row
replacement can apply it, and adding/removing selected rows does. `map` to
fresh plain records tracks the fields projected by the map and compares
those new values, so editing a projected field applies it. An edit to an
unprojected field doesn't. The equation and inline forms behaved the same.

| Computed case (`computed.rx`) | Filter of row proxies | Map to fresh `{n}` records |
|---|---|---|
| In-place write to selected `n` | No apply | Applies |
| In-place write to selected `mark` | No apply | No apply |
| Replace selected item with an equal record | No apply | No apply |
| Replace selected item, changing only `mark` | Applies | No apply |
| Replace selected item, changing `n` | Applies | Applies |
| Add or remove a selected item | Applies | Applies |
| Edit an unselected item | No apply | No apply |
| Swap selection to a different row with equal mapped output, different full record | Applies | No apply |
| Swap selection to a different row with equal visible **full** record, while deselecting the former row in the same action | Old pin applies despite equal displayed JSON; main skips | No apply |

The final swap is not a deep snapshot of filter members: the old selected
array holds live proxies, and one of them is edited during the swap. Main
also moved `sameInput` into reactive memo equality; the pin uses it in
apply. This is an observed version difference, not a guarantee that either
runtime tracks arbitrary reads through every computed container.
