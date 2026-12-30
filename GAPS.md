# Current native limits

The CLI accepts checked `.rx` modules with native primitives: box, text,
button, field, toggle, dragHandle and dropTarget. It does not accept HTML, TSX, CSS, JavaScript
components or runtime evaluation. Imported components, records, lists,
conditional regions, local actions and typed asynchronous host calls are
supported within the admitted language; unknown operations are refused
by name rather than silently approximated.

- Component expansion is static. Recursive components are refused.
- New native elements (images, menus, dialogs), explicit authored focus
  and shortcut APIs and synchronous host calls still need typed contracts.
- Drag is an internal native string-payload gesture between dedicated leaves; no
  external/OS drag, arbitrary payload, drag preview, automatic scrolling or generic pointer callback.
- Native styles use Blood box and style properties; there are no CSS
  selectors, ARIA relationships or DOM objects.
- Strings: split, replace, replaceAll, padStart, padEnd, repeat,
  localeCompare are not lowered. Lists: unseeded reduce, concat and with
  are not lowered. Explicitly seeded reduce and one-level flatMap are
  supported. Number formatting toFixed/toString is not lowered.
  See the [operation table](frontend/reader/operations.ts).
- Native windows and live IME need platform tests. Linux headless checks
  exercise the retained UI, but do not establish desktop presentation.
- Notes' native editor and filesystem host pass a headless workflow with
  actual disk persistence and fresh-process reopen; its public build and
  no-window startup pass. OS window, arbitrary concurrent writes and crash
  safety remain unmeasured.

See [engine design](docs/engine.md), [library](docs/library.md) and
[native check commands](docs/layout.md#checks).
