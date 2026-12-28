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
| `output_paint*`, `output_bands`, `output_batch` | drawing commands |
| `output_ax`, `output_splice`, `output_geometry` | the accessibility tree |
| `output_editor` | the text field |
| `window_*` | building only the visible rows |

## Limits

- Changes appear at once. There are no animations.
- Text fields have one line.
- When an update can change where elements are, which are visible, or how they are grouped, accessibility may compare every element before sending updates.
- `Semantics.receiver` has an optional setting, `.OrderedIdentity`, that sends less when rows only
  move. It gets the order wrong when rows move and hide in the same update. The default is `.Stock`.

The [README](../README.md) lists the known defects, and [GAPS.md](../GAPS.md) lists what the generator
cannot do yet.
