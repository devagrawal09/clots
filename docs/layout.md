# What is where

| Directory | What it holds |
|---|---|
| `frontend/reader/` | Checks native RX through the pinned upstream parser and typed projection |
| `generator/engine/` | The single compiler, its typed host ABI and Blood runtime fragments |
| `ui/` | Retained native screen, layout, input, drawing and accessibility in Blood |
| `examples/todo/` | Native Todo |
| `examples/tracker/` | Native issue tracker and synthetic assignment host |
| `examples/notes/` | Real Notes storage host; older UI source awaits native port |
| `examples/window/` | Default native window entry for generated apps |
| `tests/native-elements/` | Admission and direct hostless compiled-app tests |
| `tests/native-mailbox/` | Real typed worker, reply ownership, wake and draining |
| `tests/native-disk/` | Real Notes typed storage host and isolated disk checks |
| `tests/ui/`, `tests/controls/` | Native retained UI and input tests |
| `tests/window/` | Optional macOS surface and IME/focus checks |
| `scripts/` | Setup, build, and native checks |

## Checks

Run after `sh scripts/setup.sh`, setting `BLOOD_SRC` and `BLOOD_BIN` as in
the README. Use an ordinary non-root POSIX user for disk permissions.

```sh
sh scripts/check-native.sh
```

All default checks use direct native headless execution. They cover
typed admission, compiled UI, retained row lifetime, authoritative editor
values, native tracker actions, host reply order/shutdown and persistent
storage; no browser or old stock parity.

macOS surface tests are separate; they require a real renderer:

```sh
node tests/window/check.mjs build/window
node tests/window/check-focus/check.mjs build/window-focus
node tests/window/ime-probe/check.mjs build/window-ime
```

These tests exercise the lower-level window API, not a browser.
