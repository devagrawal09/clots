# Third-party licences

clots itself is MIT licensed, see [LICENSE](LICENSE). This page lists the work of others.

## Copied into this repository

| What | Where | Licence |
|---|---|---|
| Blood v0.0.19, flex layout math, adapted | `ui/layout_flex.blood`, `ui/window_layout_probe_flex.blood` | MIT, © 2026 Anomaly. Full text in both files |

Nothing else is vendored. No ReactiveScript source is copied.

## Ported from Solid

| What | Where | Licence |
|---|---|---|
| The reactive graph and its scheduler: signals, memos, pending values and the order updates run in. Written in Blood by way of our own Rust port of [Solid](https://github.com/solidjs/solid)'s `@solidjs/signals` package, 2.0.0-rc.21 | `generator/core/scalar-graph.blood`, `generator/core/list-graph.blood` | MIT, © 2023-2025 Ryan Carniato. Full text below |

No Solid file is copied as it is, but these two files follow Solid's code closely. The generator
writes them into apps without a list and into apps shaped like the issue tracker, so those built
apps contain this code too. Keep the notice below with them.

```
MIT License

Copyright (c) 2023-2025 Ryan Carniato

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Fetched by `scripts/setup.sh`, not committed

| What | Version | Licence |
|---|---|---|
| [ReactiveScript](https://github.com/solidjs/reactivescript) | `fdbcad92` | MIT, © 2026 Ryan Carniato |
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
third-party notices. An app without a list, or one shaped like the issue tracker, also contains the
code ported from Solid: include Solid's notice from above too. Node, npm, git and Xcode are tools you install yourself.
