# What is where

| Directory | What it holds |
|---|---|
| `frontend/` | Reads an RX component and turns it into a checked plan. TypeScript, run directly by Node. `sh scripts/setup.sh` puts the ReactiveScript compiler in `frontend/upstream/` |
| `generator/` | Turns a plan and a style sheet into Blood. The `.blood` files in it are pieces of the generated code. See [generator.md](generator.md) |
| `ui/` | The UI library that the generated code drives, as a Blood package called `clots`. See [library.md](library.md) |
| `examples/todo/` | The todo list from the README: component, style sheet and generated Blood |
| `examples/window/` | The small window program that `build-app.mjs` puts around a generated app |
| `examples/tracker/` | An issue tracker, twice: generated from RX, and written by hand with Blood's own toolkit in `stock/` |
| `tests/lists/` | Four small lists, checked against hand-written versions |
| `tests/ui/` | Small checks that call the UI library directly |
| `scripts/` | Setup, build, and the tracker check |

## Checks

All of these need `sh scripts/setup.sh`, `BLOOD_SRC` and `BLOOD_BIN`, as in the README. The last
argument is a new directory for the build. No window opens and nothing is timed.

```sh
node --conditions=browser scripts/check-tracker.mjs build/tracker
node --conditions=browser tests/lists/check.mjs build/lists
node --conditions=browser tests/window/check.mjs build/window
node tests/ui/check.mjs build/ui
```

The tracker check runs the same steps through the generated tracker and the hand-written one, and
compares drawing commands, accessibility tree and hit-test results after every step. It covers rows
of one height and rows with wrapped titles, with every row built and with only the visible rows
built. The list is 120 issues long unless you add other sizes at the end of the command.

Before that it runs `examples/tracker/pending.blood`, which presses buttons and searches while a save
is pending, and checks what is on screen after each action. The expected text is written in the
check. There is no hand-written version to compare with.

The list check does the same for four small lists. It compares layout and projection work and the
amount of draw data rewritten for lists of 100 and 10,000 rows. It also checks exactly which
accessibility records each update sends.

The library check makes random edits and input on one kept screen. After every turn it compares the
drawing, hit tests and accessibility tree with a screen built from nothing in the same state, and
checks that the updates sent to the host add up to the same tree. It also checks every element's
position against its row's place in the list, since both screens could share a mistake. The screens
include long and wrapped rows, rows added in bulk, and a list beside a scroll area. The window in this check
can refuse an update or take only half of it, and its screen-reader focus has to stay right when the
focused control is hidden, put back or rebuilt.

The tracker and list checks also run once with a deliberate mistake, to show that they would notice one.

The window check compares wheel offsets with stock UI for independent and nested scroll areas.
It then uses the ready-made window offscreen to check resize, focus, text edits, themes, and PNG
output. Add `--native-wake` after the build directory to open a real test window on macOS and
check background replies while idle and typing, appearance changes, and wake handles after close.
