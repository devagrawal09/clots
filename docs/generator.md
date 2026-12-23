# The generator

```js
import {generate} from './generator/generate.mjs';
const {code} = generate(plan, {sheet});
```

`plan` comes from the frontend. `scripts/blood.mjs` shows how to make one from an `.rx` file. `sheet`
is the style sheet described below. `code` is one Blood file in the namespace `clots_app`.
Anything the generator cannot do throws an `Unsupported` error that names the problem.
One gap is known: in an action that nothing uses, a write to a source that does not exist is
accepted. A plan made from an `.rx` file never contains one, because the frontend refuses the name
first.

Other options:

- `wrapping: true` makes rows as tall as their content by default. It works for apps shaped like the
  issue tracker. An ordinary list refuses it.
- `window: true` builds only the visible rows and returns a second file in `window`. It works for
  apps shaped like the issue tracker, and for an ordinary list whose style sheet has a `window`
  entry. `scripts/build-app.mjs` does not use it.

There are three kinds of app, chosen from the plan:

- **No list.** `scalar.mjs`: labels, buttons and conditional parts.
- **An ordinary list.** `plain-list.mjs`: one list in a store, rows of text and buttons. The todo
  example is one of these.
- **The issue tracker's shape.** `generate.mjs` with `core/`: a filtered list with an optimistic
  value, a text field, and requests to the program around it.

The rows in the starting data must have unique keys, or the generator refuses the app. It does not
prove that later writes keep them unique. A write that would repeat a key is refused when it
happens: see known defect 3 in the README.

## What the generated code offers

For an app without a list and for an ordinary list:

| | |
|---|---|
| `App.new(0)` | a new app with the state written in the component |
| `app_catalog()` | the fixed templates and styles, for the library |
| `App.emit(tape)` | writes the edits since the last call. Returns false if there are none |
| `App.route(records, event, bytes)` | runs the handler for an event that the library reported |

For an ordinary list, check the return value first. If `App.route` or `App.input` returns false
because of a duplicate key, `App.stop_reason()` gives `clots: two rows would have the same key`.
Other refusals can return `.None`. Ask before the next call to `route` or `input`, since either
clears the reason. The tracker's `App.stop_reason(site)`, below, is a different function.

[`examples/window/main.blood`](../examples/window/main.blood) is a complete, small program that uses
them. The tracker has more functions, for the program around it to change rows and answer requests.
[`examples/tracker/host.blood`](../examples/tracker/host.blood) uses them.

## Tracker host commands

While a save is pending, the list on screen can differ from the one the host is editing.

- A few events are ignored, see the first [known defect](../README.md#known-defects-in-this-build).
  `App.route` then returns false. `App.stop_reason(site)` says why, or returns nothing if it knows no
  reason. `site` is `target.binding.site` of the event. Ask before you send the next event.
  [`examples/tracker/pending.blood`](../examples/tracker/pending.blood) does this.
- `source_row` returns a row without the edits that wait for the save, but with the owner that Take
  guesses until the reply ("me"). `latest_length` and `latest_row` return the list as the next change
  finds it: with the waiting edits, without the guess. Use those two to answer a
  search, or to change a row and hand it back. `host.blood` does.
- `.Front` can move a row that exists only in the new list. For example, if you replace the list
  with issues 20, 21 and 22, you can move 21 to the top before the reply. There is no button to
  click for that row yet. If the key is in the old list, a filter or search hiding it makes
  `.Front` return false, even if the new list also has that key. A key missing from both lists
  returns false too.
- If a row is still visible but its deletion is waiting for the reply, `.Front` succeeds without
  moving anything and `.Patch` returns false.
- `.Swap` takes the lower position first. It returns false whenever a filter or search hides
  any row, even with no save open. During a save both positions must exist in both lists.
  For example, if you replace four rows with ten, swapping positions 0 and 5 must wait for the reply.
- `.Front` means a new list with that row first, like `d.list = [row, ...rest]` in a Solid setter. It
  is not a move inside the list, like `splice` and `unshift`. After Take, the two can put the reply on
  different rows: see the tracker note in the [README](../README.md).
- The answer to a search, `.Membership`, is a list of ids that your program worked out from its own
  data. clots does not know which titles you read, so it filters at once, even if a title came from
  `latest_row` and still waits for the save. In Solid, a setter that reads such a title makes the
  whole search wait. We saw the difference when a row was taken twice, the first Take was saved, the
  program then changed that row's title, and a search came before the last reply. Until that reply,
  clots shows the search result and Solid the rows from before it. This is only about titles: if a
  deleted or moved row is waiting, clots refuses the search, as above.

## Style sheets

RX says what is on screen. The style sheet, a `.json` file next to the `.rx` file, says how big it is
and which field is the key. An unknown or unused entry is an error.

```json
{
  "version": 1,
  "font": { "size": 13 },
  "roles": {
    "Label": { "h": 24, "token": 1 },
    "Button": { "h": 32, "token": 2 }
  },
  "list": { "key": "id", "leafWidth": "hug" }
}
```

- `font.size` and `h` are in points.
- `roles` can set `Label`, `Heading`, `Button` and `Group`.
- `token` picks a style: 0 for none, 1 for text in the theme's text color, 2 for the same on a
  surface color.
- `list.key` names the field that identifies a row. It must hold text or a whole number.
- `list.leafWidth` is `hug` (as wide as the text) or `fill` (the default).

An app without a list leaves out `list`.

To build only the visible rows of an ordinary list, add a `window` entry. `site` is the key field
again, `h` is the height of the list on screen, and `overscan` is how far beyond it rows are built.
The other values are the only ones an ordinary list accepts:

```json
"window": { "site": "id", "profile": "fixed", "realization": "window", "extent": "exact",
  "accessibility": "visible", "edges": "ListAt", "h": 240, "overscan": 40 }
```

The issue tracker uses a longer form, with `"profile": "composed-list"`. It names every element and
gives it a kind, an accessibility role, a size and a style, and it has separate light and dark
styles. [`tracker.json`](../examples/tracker/tracker.json) is the example, and
[`virtual.json`](../examples/tracker/virtual.json) adds what is needed to build only the visible rows.
`generator/sheet.mjs` checks both forms.
