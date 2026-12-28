# Notebook

Create folders, search and pin notes, edit titles and bodies, and save or delete notes.
Run these commands from the repository root with Node 22.18 or later.

## Web demo

```sh
sh scripts/setup.sh
npm ci --prefix examples/notes
node examples/notes/web.mjs
```

Open the printed URL. The demo keeps changes only for this browser session.
To replay the [96 steps](scenario.json) in Chromium without replacing the checked-in
[recording](recording.txt), run:

```sh
npx --prefix examples/notes playwright install --only-shell chromium
NOTES_RECORDING="$(mktemp)" npm --prefix examples/notes run record
```

## Native app (macOS)

Set `BLOOD_SRC` and `BLOOD_BIN` as in the [repository setup](../../README.md),
run `sh scripts/setup.sh`, then build into an empty directory:

```sh
out=$(mktemp -d)
node --conditions=browser scripts/build-app.mjs examples/notes/app.rx "$out"
"$out/app"
```

The [native host](host.blood) implements [the RX API](api.d.rx) using the
[host guide](../../docs/engine.md#writing-a-native-host). It saves to
`~/Library/Application Support/Clots Notes/notes.json`. A damaged file shows
an error rather than being overwritten. Restore a good copy and press Retry.

To test a save and restart **without touching your notebook**, use the same
throwaway home for both commands:

```sh
home=$(mktemp -d)
HOME="$home" "$out/app" check settle press 'New note' settle focus Title type 'Test note' press Save settle
HOME="$home" "$out/app" check settle tree
```

Linux checks run without a native window. Automated checks and macOS screenshots
aren't a hands-on test of the whole editing and recovery flow.
