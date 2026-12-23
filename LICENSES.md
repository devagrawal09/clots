# Third-party licences

clots itself is MIT licensed, see [LICENSE](LICENSE). This page lists the work of others.

## Copied into this repository

| What | Where | Licence |
|---|---|---|
| Blood v0.0.19, flex layout math, adapted | `ui/layout_flex.blood`, `ui/window_layout_probe_flex.blood` | MIT, © 2026 Anomaly. Full text in both files |

Nothing else is vendored. No ReactiveScript or Solid source is copied.

## Fetched by `scripts/setup.sh`, not committed

| What | Version | Licence |
|---|---|---|
| [ReactiveScript](https://github.com/ryansolid/reactivescript) | `fdbcad92` | MIT, © 2026 Ryan Carniato |
| `@solidjs/compiler`, with its platform binary | 2.0.0-rc.21 | MIT, © Ryan Carniato |
| `oxc-parser`, with its platform binary, and `@oxc-project/types` | 0.155.0 | MIT |
| `entities` | 8.1.0 | BSD-2-Clause |
| `@emnapi/core`, `@emnapi/runtime` | 1.11.3 | MIT |
| `@emnapi/wasi-threads` | 1.2.3 | MIT |
| `@napi-rs/wasm-runtime` | 1.3.1 | MIT |
| `@tybys/wasm-util` | 0.11.3 | MIT |
| `tslib` | 2.9.1 | 0BSD |

The last four rows are optional WebAssembly fallbacks. `frontend/package-lock.json` has the exact list.

## Supplied by you, used at build time

| What | Version | Licence |
|---|---|---|
| Blood compiler | 0.0.19 | MIT, © 2026 Anomaly. Its bundled parts are listed in the `THIRD-PARTY-NOTICES.md` that ships with it |
| Blood `std` and `pkg`, copied from your checkout into each build | `2d107f1` | MIT, © 2026 Anomaly |

Built apps contain Blood code. If you share a built app, include Blood's licence and check its
third-party notices. Node, npm, git and Xcode are tools you install yourself.
