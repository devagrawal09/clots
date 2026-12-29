> The native-element compiler uses explicit property and event ports as documented in
> [the engine contract](engine.md#native-primitives). Historical HTML-oriented form, label
> forwarding and DOM-ref facilities below are not part of this compiler's authored API.
> They remain lower-level library code until separately simplified.

# The UI library

`ui/` is a Blood package called `clots`. It keeps a record of everything on screen, takes a short
list of edits after each change, and brings layout, drawing, hit-testing and the accessibility tree
up to date. It uses Blood's `ui` package for the window, the drawing backend and text.

It is written for generated code. It has no stable interface yet.

**Accepted accessibility differences, not Solid matches:**

- Until the native role ABI supports `alert` and `status`, their visible text remains accessible under its ordinary element role but has no live-region announcement.
- Landmark elements and containers with landmark roles (such as `nav`, `main` and `role="region"`) retain native `Group` semantics, without a web landmark announcement. Explicit accessible names are preserved.
- Boolean `aria-pressed` on a button sets the native selected state, without a pressed announcement.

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
| `access_name` | set or clear the accessibility label override, without changing what is drawn |
| `bind` | say which handler an element reports to |
| `insert`, `moveBefore`, `remove` | change the rows of a list |
| `show` | switch a conditional part, or park it outside the visible tree while retaining its instance and bindings |
| `scroll`, `theme` | scroll a container, or switch between light and dark |

An instance is a slot number and a generation. When a slot is used again its generation goes up, so
an old event cannot reach a new row.

For a checkbox, set `Spec.checkbox` on a `.Button` and bind it with `Port.Bind`.
Set its initial `ui.CHECKED` flag or update it through `Tape.state` and `Port.Checked`.
Activating it reports `.Checked` with the proposed `event.checked`; it does not change the
displayed state until a tape accepts that value. Its accessibility role is `Switch`, like
`ui.kit.checkbox`.

Set `Spec.form` on a container and bind its submit handler with `Port.Bind`. A `.Button` with
`Spec.submit`, or Enter from an editable single-line field, reports one `.Submit` to the nearest
form's binding, even if the button has a binding of its own. An unbound inner form does not submit
an outer form. A generated app can opt a bound button into `Spec.submit_click`: the library then
reports `.Activate` instead, and the app runs the click handler and decides whether to submit after
the resulting updates settle.
`Tape.state` with `Port.Disabled` (or the initial `ui.DISABLED` flag) dims the element and its
descendants and removes them from focus and input routing while preserving their accessibility nodes.

A label can forward a click without becoming a tab stop. Give the label a `Port.LabelFor`
hole and call `Tape.label_for(label, .Some(control_bind))` after both instances are mounted.
The target is the control's `Port.Bind` hole, even if the app has not bound a handler.
`.None` unlinks it. Pressing and releasing the same label focuses and reveals its control,
and activates a button or checkbox. Dragging off leaves focus alone. Clicking an enclosed
control acts directly, without forwarding. Disabled controls never activate; clicking a
label for a disabled external control clears focus.

App refs use `Tape.ref_action(bind_hole, .Focus | .Blur | .Select)`. The Bind
hole names the live control even without a handler. Requests resolve after layout,
including controls mounted by the same tape. Stale or disabled targets are
ignored, and Focus and Select also require a visible or revealable target.
Blur clears only the addressed focus, even if the same tape hides or covers it.
Select focuses a text field and selects its committed text, including read-only fields.
Requests are evaluated in tape order but only the resulting focus is published,
so Focus followed by Select on the same ref works without a second focus
notification. Selection is retained if a later request puts focus elsewhere.
A newly focused control scrolls into view, and changing focus finishes the old
field's preedit.
`WindowApp` receives resulting events through `route_window`; direct `Loop`
callers can drain them with `take_ref_events` after successful publication.
Long chains of focus handlers yield to native input polling every 64 turns
and continue without discarding requests. Offscreen check mode drains the
chain before running the next command, but reports a possible focus loop if
eight consecutive batches of 64 turns still leave work pending. This check-only
512-update limit also counts host replies, so a large ready mailbox can trip it
without any focus handler. Normal windows have no such limit.

Bind a root node to receive `.Shortcut` events for command/control/option chords, Escape,
function keys and Blood hotkey events. The first enabled, bound root receives `event.key`
and `event.mods`. Focused editors first handle their own commands, such as Cmd+A and Cmd+Z.
Returning false from `route_window` leaves an unhandled shortcut alone.

`Loop.turn` returns one of three results:

- **`Ok`**: the frame is published.
- **`Invalid`**: the tape was malformed. Nothing changed, and the last frame still works.
- **`Rebuild`**: something failed after the edits were applied. `Loop.recover` rebuilds from
  those records and retains local edits, selection and undo for surviving fields. If only handing
  the frame to the window failed, `Loop.needs_delivery` is true and `Loop.retry` sends it again.

With `host: 0` in `Constraints` the library runs without a window. The checks use that.

## The ready-made Mac window

`build-app.mjs` adds the same [small entry point](../examples/window/main.blood) to each app.
The entry point creates the app and its `Catalog`, adapts its methods to `clots.WindowApp`,
and calls `clots.run_window(app, catalog, options)`. An app can use the same window by hand.

| App method | Contract |
|---|---|
| `emit_window(mut app, mut tape) -> bool` | Seal a full initial tape, then a new revision for each model update. Return false when there are no edits. |
| `route_window(mut app, records, event, bytes) -> bool` | Handle a routed event against the displayed revision. `bytes` holds the event's text payload; the app may reject events it does not handle. |
| `wake_ready(mut app, wake: clots.WindowWake)` | Optional, default no-op. Both runners hand over a wake handle before the first emit. `app check` consumes pending wakes between commands and before its final tree. |

For background replies, publish to a thread-safe mailbox first, then call `wake.wake() -> bool`
from the worker. The wake call needs `clots.WindowWakeHost`; provide it at the app entry point
that starts the worker. The handle is copyable and does not share the app or window state. The next
`emit_window` runs on the window thread and should drain the mailbox. Pending wakes coalesce
into one emit query, which normal input can also service; the window does not poll the mailbox.
A retained wake returns false after the runner detaches it during close.

`WindowOptions` sets the title, starting width and height, and minimum width and height (points).
For a built app, `app --title "My window" --size 900 600` overrides the title and starting size.
The window owns input, focus, hover and scrolling; it doesn't inspect app state or know which
controls are present. Resizes and interaction changes can publish without an app revision.
The native appearance follows macOS and chooses the catalog's light or dark styles; the same
appearance also applies to the window chrome and updates on native appearance changes.
If delivery fails, the window retries the same frame without routing the input again. If layout
or projection needs to be rebuilt, it rebuilds from the current records. A failure it cannot
repair closes the window and reports an error.

Run `app check` for the visible accessibility tree without showing a window. Commands run in
order; a final tree is always printed:

```sh
app check size 900 600 theme light hover Done press Done resize 600 400 png todo.png
app check focus 'Search titles' type task scroll 200 130 160 tree
```

Use `press LABEL` for the first visible enabled button with that label, `focus LABEL` for a text
field, `hover LABEL` to move over a control, and `leave` to move away. `scroll X Y DELTA` takes
points; positive values move down. `key` accepts `tab`, `shift-tab`, `enter`, `space`, `up`, `down`,
`page-up`, `page-down`, `home`, `end`, arrows, and the text-edit shortcuts `select-all`, `copy`, `cut`,
`paste`, `undo`, and `redo`. Use `key cmd-s` (or another lowercase letter) to replay a command
chord. Use `select START END` for UTF-8 byte offsets (snapped to graphemes),
or `drag X Y X Y` for pointer selection. Clipboard shortcuts in check mode use a private buffer,
not the system clipboard. `png PATH` reads the real renderer's
offscreen frame; it does not capture the desktop. The check can resize below the native minimum.
For IME replay, `preedit TEXT START END` shows a transient mark and `commit TEXT` commits it.

## Text controls

Use a `.Button` spec with `action: .Field` and a `.Bind` hole for its handler. Both modes use
the same document and edit history. The default is one line: pasted breaks become spaces,
text scrolls sideways, and Enter submits the form. `multiline: true` allows newlines, wraps at
the field's width, and scrolls vertically in a bounded box. A hugging field can grow with the text.

Omit the model value for a field that owns its own text. To control it, declare a `.Field` hole
and call `Tape.field(hole, revision, text)`. A `.Field` event carries the complete committed text
in its `value` byte span and names its `field_revision`. Echo that revision to acknowledge the
edit. A field takes the app's value when that value is different from the last one it took,
and the app has seen everything typed so far. An echo or an unchanged app value preserves
selection and undo. These rules apply while the field is focused, blurred, or disabled.

Use `Spec.label` for the visible placeholder and `Spec.access_name` for a separate accessibility
name. Both are spans into `Template.bytes`. Declare a `Port.AccessName` hole to update the name
with `Tape.access_name(hole, .Some(name))`.
`.None` clears the override and uses the visible label again; `.Some("")` is an explicitly empty
name. Blood v0.0.25 exposes only an accessibility label and value. With an explicit name the
placeholder isn't announced separately. Without one the placeholder remains the accessibility
label, never the value. The value is still the field's text. Empty fields use the theme's
muted text color for the placeholder in both themes; the stock tracker comparison explicitly
uses that color because Blood's `View.text_field` uses its configured text color for both.

Input-method marked text is only displayed until it commits. Its choice goes to the field
where the composition started, even if focus has already moved elsewhere.

**Accepted difference (Dev, Dec 28, 2026):** Chromium drops half-typed text when
Solid assigns a different field value or reassigns the current value because another
prop in the same template changed. Writing the same value to the source alone
causes no assignment, so the mark stays. clots keeps the half-typed text in all
three cases, moving the mark to the end of a new app value. In both systems a
subsequent commit appends the chosen text once. See the [native test and Chromium
recording](../tests/engine/preedit/README.md).

Cmd+A, paste or undo during preedit can discard the half-typed word. Commit
that word first if you want to keep it.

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
- When drawing changes, the drawing pass visits the whole projected scene and rewrites only draw data that differs.
- When an update can change where elements are, which are visible, or how they are grouped, accessibility may compare every element before sending updates.
- The host's screen-reader focus is the focused control while it's visible, otherwise none.
  The control must have an accessibility node; this does not move keyboard focus.
- `Semantics.receiver` has an optional setting, `.OrderedIdentity`, that sends less when rows only
  move. It gets the order wrong when rows move and hide in the same update. The default is `.Stock`.

## Speed, later

- Skip drawing work for unchanged parts of any scene, without assuming a row shape. The single
  label check used to count 4 visits at both 100 and 10,000 rows. It now counts 1,010 and
  100,010 in the Board fixture and 1,310 and 130,010 in Warehouse. The check on how many bytes
  are rewritten still applies.
- Keep projected output and hit indexes by subtree, so scrolling a pane does not walk an
  unrelated unclipped list and still accounts for overlap, overflow and hover.
- Avoid comparing every offscreen accessibility record on a scroll. Keep their positions and
  screen-reader access correct without recomputing the same scroll translation for each record.

The [README](../README.md) lists the known defects, and [GAPS.md](../GAPS.md) lists what the generator
cannot do yet.
