# Notebook

Run the web app from the repository root with Node 22.18 or later:

```sh
sh scripts/setup.sh
npm ci --prefix examples/notes
npx --prefix examples/notes playwright install --only-shell chromium
node examples/notes/web.mjs
```

Open the printed URL. The demo host answers automatically. Title and body saves
go through the host; folder creation, pinning and deleting are local to this
session. There is no disk storage.

## Record the web reference

After the setup above, run:

```sh
npm --prefix examples/notes run record
```

This replays [`scenario.json`](scenario.json) in headless Chromium and replaces
[`recording.txt`](recording.txt). It compiles the RX source with the pinned
reference compiler, lowers the JSX with `@solidjs/compiler` 2.0.0-rc.21,
and mounts on `solid-js`, `@solidjs/signals` and `@solidjs/web` 2.0.6. No native
code is involved. `NOTES_RECORDING` can point to another output file;
`NOTES_SCREENSHOTS` can point to a directory for the four PNGs.

Each frame starts with a step number and its operation. Request numbers are
assigned in call order. The `pending` line gives each outstanding request as
`[number, kind, ...arguments]`. Nothing replies unless the step says `reply`.
`field` replaces the whole text field value using a DOM input event. `press`
uses Chromium's keyboard, including focus movement and native form submission.

The rest is the laid-out DOM tree in child order, including scrollable content
outside the viewport but omitting hidden elements, comments and whitespace-only
nodes. Text runs fold HTML whitespace; field values are exact, including
newlines. `focus` means that element is `document.activeElement`; there is no
marker if focus is outside the app. `selected` is the app's pressed/selected
state. `data-folder` and `data-note` are data keys; `node` is a separate serial
assigned to each DOM row object on its first appearance. A row with the same
key and serial survived a change; a new serial means its DOM object changed.

### What Solid does with overlapping saves

Frame 10 shows a folder switch while the first save is pending. In frames
14–15, the second save has replied, but Solid holds its writes and the next
folder switch until the first save settles. The first save then fails, the
list rolls back, and the newer text typed in its editor is still there when
the note is reopened. The recording keeps the delayed frames instead of
assuming each host reply is an immediate commit. The small Solid-only
`node --conditions=browser examples/notes/hold-repro.mjs` reproduces the hold.

A retry after initial load failure sends a new load request immediately.
The pinned browser error boundary keeps its existing Retry fallback until that
request lands (frames 2–4).

With the compiler used here, `<button aria-pressed={selected}>` with a boolean
emits an empty attribute for true and omits it for false. The app uses the
strings `"true"` and `"false"` for ARIA, and real booleans for DOM `checked`
and `disabled`.

The web and Solid reference builds check the RX, then drop native style attributes and use a stand-in for the imported palette. The browser uses `style.css`.
