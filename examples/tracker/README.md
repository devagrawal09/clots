# Native issue tracker

An ordinary local RX app using the same generator and retained native UI as
every other app. Search and filter the list, select a row, add or delete it,
or move it to the top. Each row has a durable ID, not a viewport slot.
Assignment is a typed asynchronous call to the adjacent synthetic Blood host.
The control shows a pending state and disables duplicate assignment; in this
demo issue 2 deliberately rejects to exercise failure. Search/ordering and
local mutations do not call a host. The app follows the system appearance.
There is no account, file, database or external network dependency.

```sh
node scripts/build-app.mjs examples/tracker/tracker.rx build/tracker
build/tracker/app
node examples/tracker/check.mjs build/tracker-check
```

The direct native check uses real generated controls and editor events, then
delivers the real typed Host response at an explicitly chosen checkpoint.
It tests row identity on reorder, filters, search, local insertion/deletion,
assignment pending/accepted/failed, and control disabling. No browser or
stock UI equivalence is part of this example.
