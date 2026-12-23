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
prove that later writes keep them unique: see known defect 3 in the README.

## What the generated code offers

For an app without a list and for an ordinary list:

| | |
|---|---|
| `App.new(0)` | a new app with the state written in the component |
| `app_catalog()` | the fixed templates and styles, for the library |
| `App.emit(tape)` | writes the edits since the last call. Returns false if there are none |
| `App.route(records, event, bytes)` | runs the handler for an event that the library reported |

[`examples/window/main.blood`](../examples/window/main.blood) is a complete, small program that uses
them. The tracker has more functions, for the program around it to change rows and answer requests.
[`examples/tracker/host.blood`](../examples/tracker/host.blood) uses them.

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
