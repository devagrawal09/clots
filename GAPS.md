# Current limits

The CLI accepts `.rx` entries and imports, not TSX, JavaScript components or CSS. It checks the
pinned RX language and a TypeScript projection before generating Blood. A checked RX program
may still use an operation the native generator does not implement.

- Components expand at their call sites. Recursive components are refused by name.
- The native window is tested on macOS. The hostless tests run a real retained UI loop, not a
  browser, and do not verify system fonts, window appearance or text input methods.
- The Notes replay compares all 96 steps, including editing, keyboard focus, failed saves,
  overlapping actions and retries. Disk and restart tests use temporary homes, not a power-loss simulation.
- Typed control handles support focus and blur, plus select on text fields. They are not DOM nodes:
  layout reads such as `offsetHeight`, container event targets and `scrollTo` are not supported.
- Native styles use Blood boxes and light/dark palettes. Class names do not load CSS. Native
  markup does not provide DOM objects, browser drag data or arbitrary JavaScript evaluation.
- `scripts/check-tracker.mjs` is still a separate legacy regression, not evidence that the RX
  CLI can run the tracker. Its limitations are listed in the [README](README.md#known-defects-in-the-older-generator-and-ui-library).

See the [check commands](docs/layout.md#checks) and [engine design](docs/engine.md). The older
25-app survey tested a retired generator and does not describe the current CLI.

## Native operations and markup

The [operation table](frontend/reader/operations.ts) is the reader's allowlist.
It distinguishes receivers using the TypeScript projection: a record's `replace`
field does not become a string operation just because of its name.

- Strings: `split`, `replace`, `replaceAll`, `padStart`, `padEnd`, `repeat`,
  and `localeCompare` are not lowered. This includes plain-text replacements and
  splits, not only regex variants.
- Lists: `flatMap`, `reduce`, `concat`, and `with` are not lowered.
  RX's `indexOf(list, predicate)` is distinct from `list.indexOf(value)`.
- Numbers: `toFixed` and `toString` are not lowered. The pinned RX checker
  does not expose ambient JS globals such as `Number`, `parseInt`, `parseFloat`,
  `Math`, `isNaN`, or `isFinite`.
- The native reader accepts `<br />` and `<hr />` subject to RX's HTML
  nesting rules. It refuses `select`, `option`, `progress`, `meter`, `datalist`,
  and `img`, which lack native widgets, and the `title` attribute, which lacks
  a native tooltip. The reader does not blanket-refuse forms.

Run `node --conditions=browser --conditions=development tests/engine/operations.mjs`
to compare all enabled operations through pinned RX against real JavaScript.
Add `--native` with `BLOOD_BIN` and `BLOOD_SRC` set to compare the native output too.

- Native `<input>` supports omitted type, `text` and `checkbox`. Other input
  types (including `email` with its browser sanitization and validation) and
  dynamic type selection are refused, not approximated by a text field.
- A button may contain markup for its label, but not nested interactive
  buttons or fields. The native `details` disclosure widget is not implemented.
- A whole native style must be a record or `undefined`, not a CSS string,
  number, function or list. Native styles are removed from the web projection.
- Buttons support checked dynamic submit behavior, but not reset. A type that
  might be reset is refused by name. Textarea defaults can be text or
  interpolation; use a text expression instead of child markup/control flow.
- Synchronous imported host calls are refused by name. The native host ABI
  currently supports typed requests and asynchronous replies only.
- See [accessibility roles](docs/engine.md#accessibility-roles) for the native
  vocabulary, named refusals, and the accepted announcement differences for
  alerts/status text, landmark containers and pressed buttons.
