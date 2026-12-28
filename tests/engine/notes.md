# Notes reference traces

With `scripts/setup.sh` done and `npm ci --prefix tests/engine` installed, run:

```sh
node --conditions=browser tests/engine/notes.mjs all > notes-oracle.json
```

Choose `m2`, `m3`, or `m4` to emit a single suite. The Notes directory defaults
to `examples/notes`. This compiles the original RX
with the pinned reference compiler, runs Solid 2.0.6 and uses Notes' unmodified
`memoryHost`. It needs neither a browser nor Blood.

- **M2:** show loading, reply successfully, select folders and notes, cancel
  and confirm deletions. No typing, checkbox, or failed/delayed reply steps.
- **M3:** add editing, search, folders, Tab/Enter and checkbox changes. Each
  request receives a successful reply on the very next step. A failed save's
  retry is omitted; the attempted save itself succeeds.
- **M4:** all 96 turns, including errors and overlapping saves. The
  headless run must match `recording.txt` exactly after applying the same DOM
  projection (tree order, folded visible text, exact field values, disabled,
  focus, selected state, row identities and outstanding host requests).

## JSON contract

`suites[]` has a `milestone`, an `events` array and a `frames` array. Feed in
`events[i]` and compare the resulting publication with `frames[i]`. The first
event is `mount`. Controls are zero-based positions in the **preceding**
frame's button or input array, each in displayed document order. All visible
buttons are listed, including disabled ones; `frame.clickable` gives the
subset of button indices that accept a click. The input array includes
single-line text, textarea and checkbox controls.

```text
{kind:"mount"}
{kind:"click", button:0}
{kind:"input", input:2, value:"New title"}
{kind:"change", input:4, checked:true}
{kind:"key", target:{kind:"input", index:3}, key:"Tab"}
{kind:"reply", request:2, ok:true, value:7}
{kind:"reply", request:3, ok:false, error:{name:"Error", message:"save failed"}}
```

`frames[i].requests` lists requests issued by this event; `pending` lists all
still outstanding after it. Each request is `{request, type, method, args}`;
request numbers start at 1 per suite. The `value` in a successful reply is
the real host result, not a flag standing in for the result.

`leaves` are nonblank visible text nodes in order; their raw text, including
embedded newlines, is preserved. Button labels and clickable indices are also
given separately. `inputs` provides exact `value` or `checked`, type and
`disabled`. `focus` is null or a `{kind,index}` control target in this frame.
`rows` gives Solid's serial for each folder/note node so callers can compare
retention/remounting independently of the native key representation.
`recordedStep` is one-based provenance, not an event address: the subsets
are freshly replayed and can move or change reply steps.

The original first 54 steps number explicit replies separately from later-added
pin, delete and folder calls. The recording's `accepted` lines identify those
extra acknowledgments. `event.after` releases them before capturing the frame.
`accept: false` simulates rejection before dispatch, so the native host cannot
persist an edit that was never accepted. A successful dispatch may still fail,
for example when a late save addresses a deleted note. The [disk tests](disk/README.md)
exercise actual write failures, independent of this scripted replay.
