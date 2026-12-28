# The UI library

`ui/` is a Blood package called `clots`. It keeps a record of everything on screen, takes a short
list of edits after each change, and brings layout, drawing, hit-testing and the accessibility tree
up to date. It uses Blood's `ui` package for the window, the drawing backend and text.

It is written for generated code. It has no stable interface yet.

## One update

```
event ──▶ Loop.event ──▶ your handler ──▶ edits on a Tape ──▶ Loop.turn ──▶ window
```

- **`Catalog`** holds the fixed templates (the elements of a row, for example) and the light and dark
  styles. It is made once.
- **`Tape`** holds the edits for one update. Call `begin` with a revision number higher than the last
  one, then the edits, then `commit`.
- **`Loop`** owns everything that is kept between updates. `Loop.turn` applies a tape and publishes
  the frame. `Loop.event` takes a window event and reports what the user did.

A template has numbered holes where the data goes. An edit names an instance of a template and the
number of the hole:

| Edit | What it does |
|---|---|
| `mount` | make a new instance of a template |
| `text`, `style`, `field`, `state` | set a text, a style, a text field's value, or an on/off state |
| `bind` | say which handler an element reports to |
| `insert`, `moveBefore`, `remove` | change the rows of a list |
| `show` | switch a conditional part |
| `scroll`, `theme` | scroll a container, or switch between light and dark |

An instance is a slot number and a generation. When a slot is used again its generation goes up, so
an old event cannot reach a new row.

`Loop.turn` returns one of three results:

- **`Ok`**: the frame is published.
- **`Invalid`**: the tape was malformed. Nothing changed, and the last frame still works.
- **`Rebuild`**: something failed after the edits were applied. Start a new `Loop` with a full tape.
  If only handing the frame to the window failed, `Loop.needs_delivery` is true and `Loop.retry`
  sends the same frame again.

With `host: 0` in `Constraints` the library runs without a window. The checks use that.

## The ready-made Mac window

`build-app.mjs` adds the same [small entry point](../examples/window/main.blood) to each app.
The entry point creates the app and its `Catalog`, adapts its two methods to `clots.WindowApp`,
and calls `clots.run_window(app, catalog, options)`. An app can use the same window by hand.

| App method | Contract |
|---|---|
| `emit_window(mut app, mut tape) -> bool` | Seal a full initial tape, then a new revision for each model update. Return false when there are no edits. |
| `route_window(mut app, records, event, bytes) -> bool` | Handle a routed event against the displayed revision. `bytes` holds the event's text payload; the app may reject events it does not handle. |

`WindowOptions` sets the title, starting width and height, and minimum width and height (points).
For a built app, `app --title "My window" --size 900 600` overrides the title and starting size.
The window owns input, focus, hover and scrolling; it doesn't inspect app state or know which
controls are present. Resizes and interaction changes can publish without an app revision.
The native appearance follows macOS and chooses the catalog's light or dark styles; the same
appearance also applies to the window chrome. If delivery fails, the window retries the same
frame without routing the input again. If layout or projection needs to be rebuilt, it rebuilds
from the current records. A failure it cannot repair closes the window and reports an error.

Run `app check` for the visible accessibility tree without showing a window. Commands run in
order; a final tree is always printed:

```sh
app check size 900 600 theme light hover Done press Done resize 600 400 png todo.png
app check focus 'Search titles' type task scroll 200 130 160 tree
```

Use `press LABEL` for the first visible enabled button with that label, `focus LABEL` for a text
field, `hover LABEL` to move over a control, and `leave` to move away. `scroll X Y DELTA` takes
points; positive values move down. `key` accepts `tab`, `shift-tab`, `enter`, `space`, `up`, `down`,
`page-up`, `page-down`, `home`, `end`, and the text-edit shortcuts `select-all`, `copy`, `cut`,
and `paste`. Clipboard shortcuts use the system clipboard. `png PATH` reads the real renderer's
offscreen frame; it does not capture the desktop. The check can resize below the native minimum.

## Building only the visible rows

Normally every row is built. A list can instead build only the rows on screen and keep the others as
data. This is chosen per list with a `WindowPolicy`, never guessed. Row heights are exact, or
estimated and corrected once a row has been laid out.

`WindowSite.resolve` refuses, with a reason, a list that has no keys, is not in a bounded scroll
area, is inside another such list, or has rows that depend on each other, stick, or draw outside the
list. Screen readers then see only the rows that are built, so the policy has to say so
(`accessibility: .Visible`).

## Files

| Files | Part |
|---|---|
| `contract`, `schema`, `loop` | the edits, the shared types, and one update |
| `records*` | elements, rows and their order |
| `layout*` | sizes and positions |
| `projection*` | what is visible, hit-testing, focus and scrolling |
| `output_paint*`, `output_bands` | drawing commands |
| `output_ax`, `output_splice` | the accessibility tree |
| `output_editor` | the text field |
| `window_*` | building only the visible rows |

## Limits

- Changes appear at once. There are no animations.
- Text fields have one line.
- When drawing changes, the drawing pass visits the whole projected scene and rewrites only draw data that differs.
- When an update can change where elements are, which are visible, or how they are grouped, accessibility may compare every element before sending updates.
- `Semantics.receiver` has an optional setting, `.OrderedIdentity`, that sends less when rows only
  move. It gets the order wrong when rows move and hide in the same update. The default is `.Stock`.

## Speed, later

- Skip drawing work for unchanged parts of any scene, without assuming a row shape. The single
  label check used to count 4 visits at both 100 and 10,000 rows. It now counts 1,618 and
  160,018 in the Board fixture and 2,118 and 210,018 in Warehouse. The check on how many bytes
  are rewritten still applies.
- Keep projected output and hit indexes by subtree, so scrolling a pane does not walk an
  unrelated unclipped list and still accounts for overlap, overflow and hover.
- Avoid comparing every offscreen accessibility record on a scroll. Keep their positions and
  screen-reader access correct without recomputing the same scroll translation for each record.

The [README](../README.md) lists the known defects, and [GAPS.md](../GAPS.md) lists what the generator
cannot do yet.
