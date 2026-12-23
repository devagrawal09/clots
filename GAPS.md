# What clots can't do

This page is about the build in this repository. When clots cannot handle an app it stops and
names the reason. It does not generate something close.

To see how far the generator goes, we wrote 25 small list apps, each for its own subject: a todo
list, a bus board, a chat, and so on. They are not in this repository.

- **6 generate.** 4 of those compile and match.
- **2 of the 6 do not compile.** The generator accepts them, but Blood rejects the result.
- **19 are refused.** 2 of those will stay refused.

## The 25 apps

"Needs" lists what is missing, not only the first thing the generator complains about.

| App | What it is | This build | Needs |
|---|---|---|---|
| boarding | passengers, board or undo | generates, matches | |
| reading-queue | books, one switch changes every row's button | generates, matches | |
| team-roster | people, on call or not | generates, matches | |
| workshop | classes, sign up or cancel | generates, matches | |
| count-badges | bookings with three counts | generates, does not compile | removing a row whose key is text |
| groceries | add rice, remove items | generates, does not compile | removing a row whose key is text |
| playlist | tracks with an optional note in the row | refused | conditional content in a row |
| tagged-feed | posts drawn two ways, by kind | refused | conditional content in a row |
| tickets-counter | tickets with a filter and a count | refused | a filter on an ordinary list |
| mapped-addresses | labels made from address records | refused | mapping a list into new records |
| inline-notes | a text field in every row | refused | form controls |
| inventory-alerts | stock counts that add up | refused | more operators |
| todo | add, tick, remove, hide done | refused | several steps in one click, more operators, form controls, append by spread, a filter on an ordinary list |
| two-stores | two sources joined into one list | refused | several steps in one click, concat |
| task-pages | a list in pages | refused | several steps in one click, more operators, lists that aren't a keyed store array, slice, element attributes |
| sortable-table | a table sorted by column | refused | several steps in one click, more operators, lists that aren't a keyed store array, sort, element attributes |
| search-list | search as you type | refused | more operators, form controls, lists that aren't a keyed store array |
| shared-workbench | repairs waiting for one bench | refused | several steps in one click, element attributes, pending and optimistic values |
| empty-shelf | two lists, with a message when one is empty | refused | more than one list, conditional content beside the list, a filter on an ordinary list |
| grouped-groceries | one store shown as two lists | refused | more than one list, a filter on an ordinary list |
| master-detail | albums and the tracks of one album | refused | more than one list, a filter on an ordinary list |
| card-siblings | a card and a loose note for each row | refused | conditional content beside the list |
| nested-comments | comments with replies | refused | more than one list (nested) |
| chat | messages and a send box | refused on purpose | see below |
| drag-queue | reorder by dragging | refused on purpose | see below |

## Missing shapes

Most needed first. The number is how many of the 25 apps need it. Some counts include chat or
drag-queue, which stay refused anyway.

1. **Several steps in one click** (7 apps): `let`, `if`/`else`, an early return, or more than one
   write in a handler or action.
2. **More operators and string functions** (6 apps): `-`, `*`, `trim`, `toLowerCase`, `includes`,
   `localeCompare`, and `+` on row fields, which needs a check that the result stays a safe whole
   number.
3. **Form controls** (4 apps): text field, checkbox, submit.
4. **Lists that aren't a keyed store array** (4 apps): constant arrays, arrays of strings, rows
   without a key.
5. **More than one list** (4 apps): side by side, or one inside another.
6. **Sort, slice and concat** (3 apps).
7. **Element attributes** (3 apps), such as `disabled`.
8. **Append by spread** (2 apps): `todos := [...todos, item]`.
9. **Conditional content beside the list** (2 apps): a message when the list is empty, or a second
   element for each row.
10. **Pending and optimistic values in ordinary apps** (1 app).

The build here also lacks four smaller things that these apps use:

- conditional content inside a row
- a filter on an ordinary list
- mapping a list into new records
- writing to a list that is the whole store. Keep the list in a field, as in `state.todos`

It cannot build only the visible rows of an ordinary list either.

The [issue tracker example](examples/tracker) does use a text field, a filter and an optimistic
value. The generator supports those for that one shape of app, with a longer style sheet and
hand-written Blood around it. It does not support them in general.

## Refused on purpose

**chat.** This app sizes its message box with a stylesheet and scrolls a DOM element to the bottom
after each send. clots has no CSS and no element handles, so it refuses the app by name instead of
drawing a list that scrolls differently from the web.

**drag-queue.** This app is driven by browser drag-and-drop events and their data-transfer object.
A native host has no equivalent of those, so clots refuses the app by name. The same reorder written
as buttons generates.
