# Current native limits

The CLI accepts checked `.rx` modules with native primitives: box, text,
button, field, toggle, dragHandle, dropTarget, packaged image, and the constrained root stack/dialog. It does not accept HTML, TSX, CSS, JavaScript
components or runtime evaluation. Imported components, records, lists,
conditional regions, local actions and typed asynchronous host calls are
supported within the admitted language; unknown operations are refused
by name rather than silently approximated.

- Component expansion is static. Recursive components are refused.
- New native elements (menus), arbitrary stack/overlay placement, general authored focus
  and shortcut APIs and synchronous host calls still need typed contracts.
- One explicit conditional root-stack dialog is supported; nested/parallel dialogs, portals,
  arbitrary backdrop actions, and platform window/accessibility/IME validation remain outside the slice.
- Drag is an internal native string-payload gesture between dedicated leaves; no
  external/OS drag, arbitrary payload, drag preview, automatic scrolling or generic pointer callback.
- Packaged images are a static slice with explicit local manifest,
  numeric width/height and centered contain. Ordinary typed host apps may
  select immutable packaged keys; asset validation runs before the host
  starts. Standing-stream combinations are refused by name. No URL/runtime
  file/host image sources, animation, arbitrary payload or generic media.
- Native styles use Blood box and style properties; there are no CSS
  selectors, ARIA relationships or DOM objects.
- Strings: split, replace, replaceAll, padStart, padEnd, repeat,
  localeCompare are not lowered. Lists: unseeded reduce, concat and with
  are not lowered. Explicitly seeded reduce and one-level flatMap are
  supported. Number formatting toFixed/toString is not lowered.
  See the [operation table](frontend/reader/operations.ts).
- Ordinary imperative failed reads have an untyped catch path; typed catches, finally,
  explicit throw lowering and external uncaught/panic reporting policy remain outside
  the measured slice. The initial pending snapshot without a committed value is not
  tested by this contract. Untracked graph memo peek now retains sampled pending
  and error outcomes without subscribing (see the graph-peek verification entry).
  The mixed sampled-left failure with a later tracked question still in its initial
  load can still show pending instead of the caught error, and an authored async
  first-paint default is not lowered correctly. Both have actual nonconforming
  diagnostic replays. Composite pending? verdicts and speculative availability
  ordering are not covered by this fix.
- OpenCode is a synthetic-tested canonical loopback adapter with optional launch-scoped
  Basic authentication and explicit older history (five nonempty pages per
  current window). No complete/automatic history crawling, all cursor-cycle
  handling or scroll-anchor guarantee. Stock server compatibility, TLS/remote
  origins, credential UI/vault, and model/provider execution are outside the
  measured slice. Tool cards show the typed historical/live name and status,
  and bounded terminal plain text (8192 UTF-8 bytes including separators,
  up to 64 content entries). Files are placeholders only; no rich Markdown,
  code/media rendering or fetched file results, no historical input/metadata
  rendering, and no general redaction guarantee for server-supplied text.
- Native windows and live IME need platform tests. Linux headless checks
  exercise the retained UI, but do not establish desktop presentation.
- Notes' native editor and filesystem host pass a headless workflow with
  actual disk persistence and fresh-process reopen; its public build and
  no-window startup pass. OS window, arbitrary concurrent writes and crash
  safety remain unmeasured.

See [engine design](docs/engine.md), [library](docs/library.md) and
[native check commands](docs/layout.md#checks).
