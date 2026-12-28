# Engine mutation checks

Each edit was made alone in a disposable copy. The RX input and pinned Solid oracle stayed
unchanged. Run `node --conditions=browser tests/engine/check.mjs NAME` for the indicated fixture,
or `node --conditions=browser tests/engine/reader.mjs` for reader checks. Frame 0 is mount.
A compiler failure does not count as detecting a change in runtime behavior.

## Previously missed cases

| Deliberate change | First failure |
| --- | --- |
| Skip matching the middle occurrences after equal ends | `occurrences`, frame 4 |
| Ignore the explicit projection key | `projection`, frame 2 |
| Treat zero as true | `truth`, frame 0 |
| Treat the empty string as true | `truth`, frame 0 |
| Clamp all negative slice bounds to zero | `truth`, frame 0 |
| Lower `??` as `\|\|` | `truth`, frame 0 |
| Admit a prior revision with a still-live target | `growth`, stale revision assertion |

## Ten additional edits

| Deliberate change | First failure |
| --- | --- |
| Skip recursive component detection | Reader expected rejection |
| Allow a source with unknown type | Reader expected rejection |
| Ignore TypeScript diagnostics | Reader expected rejection |
| Read captured sources from the draft | `drafts`, frame 1 |
| Pass committed state to a functional updater | `drafts`, frame 1 |
| Discard a block callback’s return value | `drafts`, frame 2 |
| Ignore extent changes when validating memo reads | `growth`, frame 1 |
| Match a projected row more than once for repeated keys | `keys`, frame 4 |
| Accept a prior generation of a live slot | `occurrences`, generation assertion |
| Ignore the routed binding | `occurrences`, binding assertion |

## Hosted presentation

`node --conditions=browser tests/engine/hosted-presentation.mjs --mutation`
builds the Notes m2 replay with only its generated dark style palette
replaced by the light palette. It requires light parity, then requires
the first dark frame to fail on style 0. The published dark flag and
both palette samples remain correct; text, controls, and requests still
agree before the style assertion. Run without `--mutation` for all
Notes milestones and the control helper in light and dark.

## Frame and dependency checks

These temporary generator edits were each built and replayed separately. Frame 0 is the mount.

| Deliberate edit | First failure |
| --- | --- |
| Track a `peek` read | `observed`, frame 1, text |
| Drop a read of a not-yet-present list index | `observed`, frame 3, text |
| Always pass callback index 0 | `values`, frame 0, text |
| Insert equal ranks before earlier rows | `sort-ties`, frame 1, row identity |
| Send styles at mount only | `presentation-cycle`, light frame 1, style 1 |
| Resolve both palettes as light | `presentation-cycle`, dark frame 0, style 1 |
| Ignore the disabled gate | `fieldset`, frame 0, controls |
| Leave a rejected question marked loading | `derived/effects`, frame 1, missing `answers=\|Failed` |

The last edit also kept the error, so a surrounding error fallback alone did not distinguish it.
The caught effect must receive the failure, not wait forever for a value that has already arrived.

## Held actions, measurement caps and subscriptions

- Gate group `drop-wait` runs both planted mistakes on `joined-waits`.
  `--drop-wait` still discards *every* adopted wait. After flush queues began
  adopting both partners into the joining click, it exposes both writes one
  frame earlier, at click frame 3. `--drop-second-wait` keeps the first wait
  but discards the second, exposing both writes on reply frame 4. Each assertion
  checks the exact event, frame, expected leaves and actual leaked values.
- `forms` shares binding groups across component instances in `per-instance`:
  the click at frame 3 erases the other field's `South draft` with `South model`.
- Ignoring either `STYLE_MAX_W` or `STYLE_MAX_H` fails `maxima` at light
  frame 0, style 0. The next four clicks change each limit independently.
- Editing `examples/todo/generated.blood`, even by one byte, fails the `todo`
  case before the native build. Regenerate with
  `node --conditions=browser scripts/build-app.mjs examples/todo/todo.rx --print > examples/todo/generated.blood`.
- Dropping the retained read edges in `notification` trips `verify_jobs` at
  `ordering` frame 1. The full-walk comparison checks owner and site, not
  just the number of pending jobs.
- `chromium-owners` omits recursive reconciliation when replacing a projected
  record's fields. The first parent reversal in `tree` (frame 4) must replace
  `label draft` with `Group 3`; losing input identity elsewhere is not enough.
