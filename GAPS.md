# Current limits

The CLI accepts `.rx` entries and imports, not TSX, JavaScript components or CSS. It checks the
pinned RX language and a TypeScript projection before generating Blood. A checked RX program
may still use an operation the native generator does not implement.

- Components expand at their call sites. Recursive components are refused by name.
- The native window is tested on macOS. The hostless tests run a real retained UI loop, not a
  browser, and do not verify system fonts, window appearance or text input methods.
- The Notes comparison covers loading, an immediate successful reply, folder and note selection,
  confirmation and deletion. Controlled text editing, submit, keyboard focus, delayed actions,
  error handling and overlapping optimistic saves are not yet covered by the native comparison.
- Native styles use Blood boxes and light/dark palettes. Class names do not load CSS. Native
  markup does not provide DOM objects, browser drag data or arbitrary JavaScript evaluation.
- `scripts/check-tracker.mjs` is still a separate legacy regression, not evidence that the RX
  CLI can run the tracker. Its limitations are listed in the [README](README.md#known-defects-in-the-older-generator-and-ui-library).

See the [check commands](docs/layout.md#checks) and [engine design](docs/engine.md). The older
25-app survey tested a retired generator and does not describe the current CLI.
