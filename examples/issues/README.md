# Issues

`app.rx` is a tracker with an eager, scrollable list. The same RX is intended
for the web and native build. The sample hosts seed 120 issues and return
assignments and new issues; the RX component owns edits for this session.
There is no persistence or shared database.

From the repo root, set up the pinned compiler and install the web dependencies:

```sh
sh scripts/setup.sh
npm ci --prefix examples/issues
node examples/issues/web.mjs
```

Open the localhost URL it prints. To check the recorded reference, use a local
Chromium (set `CHROMIUM` to its executable) or install Playwright's own
Chromium shell in a disposable folder:

```sh
browser_dir="$(mktemp -d)"
export PLAYWRIGHT_BROWSERS_PATH="$browser_dir"
trap 'rm -rf "$browser_dir"' EXIT
examples/issues/node_modules/.bin/playwright install chromium --only-shell
npm run record --prefix examples/issues
npm run record --prefix examples/issues -- --mutate
node examples/issues/record.mjs tests/engine/list-edits
```

`--write` replaces the recording. Normal runs compare it byte for byte;
`--mutate` succeeds only if it detects a deliberately wrong assignment at
the expected frame. Each line lists requests, labels, field values and focus,
scroll position, and a sample of rows. The digest covers all rows in order,
including their DOM lifetimes. Browser screenshots are not the reference.

The separate `tests/engine/list-edits` scenario changes list data and tests
row identity, draft text and key traversal before any windowing is added.
It also checks scroll clamping on the rendered DOM, including after changes
to the list in the same turn.

The native reader accepts `e.target.value` on the field's own handler; it
still needs the scroll-area `ref`/`scrollTo` effect. Check it without compiling:

```sh
node --conditions=browser scripts/build-app.mjs examples/issues/app.rx --print
node --conditions=browser scripts/build-app.mjs tests/engine/list-edits/app.rx --print
```
