# The RX generator

```js
import {generate} from './scripts/blood.mjs';
const {code} = await generate('examples/todo/todo.rx');
```

The reader checks RX and maps the TypeScript projection back to its expressions. The
[engine](engine.md) generates one native `clots_app` file. No style sheet or list profile is needed.
Create `App {}` and `app_catalog()`. Call `app.start(mut tape)` once and use
`app.click(records, target, mut tape)` on an activation. A successful call produces a sealed tape;
pass it to `Loop.turn` before the next event. See the [window](../examples/window/main.blood).

The following describes the legacy tracker build used by `scripts/check-tracker.mjs`, not the CLI.

## Tracker host commands

While a save is pending, the list on screen can differ from the one the host is editing.

- A few events are ignored, see the first [known defect](../README.md#known-defects-in-the-older-generator-and-ui-library).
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

## Tracker style sheet

The issue tracker uses a sheet with `"profile": "composed-list"`. It names every element and
gives it a kind, an accessibility role, a size and a style, and it has separate light and dark
styles. [`tracker.json`](../examples/tracker/tracker.json) is the example, and
[`virtual.json`](../examples/tracker/virtual.json) adds what is needed to build only the visible rows.
`generator/sheet.mjs` checks this sheet.
