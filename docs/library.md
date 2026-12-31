The native-element compiler uses explicit property and event ports as documented in
[the engine contract](engine.md#native-primitives).

# The UI library

`ui/` is a Blood package called `clots`. It keeps a record of everything on screen, takes a short
list of edits after each change, and brings layout, drawing, hit-testing and the accessibility tree
up to date. It uses Blood's `ui` package for the window, the drawing backend and text.

It is written for generated code. It has no stable interface yet.

Accessibility uses native roles from `Spec.role` (or the native kind/action when it is absent),
explicit `access_name` and current control values. Decorative nodes and genuinely hidden or
occluded geometry are omitted. A text caption is not a routing relationship; pressing it
does not focus or activate a neighboring control. There is no separate ARIA role/hidden
adapter or web landmark model.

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
| `access_name` | set or clear the native accessible name, without changing what is drawn |
| `bind` | say which handler an element reports to |
| `drag_payload` | set a drag source's exact private UTF-16 string value |
| `image_asset` | select an immutable packaged image index; zero is unavailable |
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

A button with a binding emits `.Activate` for its own native pointer or keyboard activation.
A checkbox emits `.Checked` for its own proposed value. Enter and Space activate the focused
button or checkbox. A single-line field has no implicit action on another control; a multiline
field inserts a line break. The application decides whether to attach another explicit shortcut
or button action.

`Tape.state` with `Port.Disabled` (or the initial `ui.DISABLED` flag) dims the element and its
descendants and removes them from focus and input routing while preserving their accessibility nodes.

Dedicated drag leaves use `Spec.drag` on a nonfocusable Text node. `Port.DragPayload` belongs
only to the source; its retained generation-bearing byte slot holds exact UTF-16 units, including
empty and unmatched surrogate strings. The target uses `Port.Bind`, emits only `.Drop`, and receives
no implicit pointer or keyboard activation. Native projection captures one actual source Pick and
payload identity at primary Down, validates it on every publication, and consumes the gesture before
emitting a Drop at primary Up to the current frontmost clipped target. Disabled explicit surfaces
block lower native hits. Source and target revisions, handles, instance/binding and source payload
identity are rechecked during generated dispatch; payload bytes are read from matching Records,
not supplied by a caller or inferred from the accessible name. Ordinary control capture is unchanged.
This is current retained authority validation, not cryptographic gesture authentication.

Packaged static images use a noninteractive Text-backed leaf with explicit Image role,
`Spec.image` and `Port.ImageAsset`. The catalog owns approved immutable encoded bytes.
A window-scoped lazy registry uses the pinned decoder and uploads each referenced asset once;
the draw phase emits centered contain geometry through the native ImageInst, preserving
the inherited clip and exact current texture identity. Asset zero uses visible unavailable
text and an explicit accessibility suffix. A failed upload does not acknowledge a new frame;
normal `Loop.recover` rebuilds the retained Records without repeating the app action.
Releasing the registry clears the image buffer and invalidates frame readiness; explicit
recover can rebuild using fresh native resources. Native window teardown releases the live
owned registry before closing its host; no physical window or GPU presentation measurement
is implied by the C recording receiver.

An explicit `Spec.modal` on the attached conditional root is not inferred from a Dialog role,
paint tier or input-blocking geometry. Records validates one attached modal generation under a
root Stack, rejects simultaneous or parked authority and rejects a conflicting retained Catalog
marker atomically. While active, only its subtree participates in native Picks, generated dispatch,
Tab, drag, scroll and the published accessibility tree. Its explicit binding receives unmodified
Escape when the editor or drag does not consume it. A scope transition cancels the old gesture
and unaccepted editor composition; accepted text, ordinary model data and retained background
ownership remain. Initial focus is the first displayed eligible modal control if present. Exact
still-live eligible prior focus can be restored on close, never a compatible remount. Ordinary
geometry-only blockers and inline groups retain their distinct behavior.

Explicit native focus requests use `Tape.ref_action(bind_hole, .Focus | .Blur | .Select)`. The Bind
hole names the live control even without a handler. Requests resolve after layout,
including controls mounted by the same tape. Stale or disabled targets are
ignored, and Focus and Select also require a visible or revealable target.
Blur clears only the addressed focus, even if the same tape hides or covers it.
Select focuses a text field and selects its committed text, including read-only fields.
Requests are evaluated in tape order but only the resulting focus is published,
so Focus followed by Select on the same ref works without a second focus
notification. Selection is retained if a later request puts focus elsewhere.
A newly focused control scrolls into view, and changing focus finishes the old
field's preedit in ordinary focus transitions. An explicit modal authority change is different:
it retires the unaccepted composition and prevents late acceptance outside its authority.
`WindowApp` receives resulting events through `route_window`; direct `Loop`
callers can drain them with `take_ref_events` after successful publication.
Long chains of focus handlers yield to native input polling every 64 turns
and continue without discarding requests. Offscreen check mode drains the
chain before running the next command, but reports a possible focus loop if
eight consecutive batches of 64 turns still leave work pending. This check-only
512-update limit also counts host replies, so a large ready mailbox can trip it
without any focus handler. Normal windows have no such limit.

Outside an active explicit modal, bind a root node to receive `.Shortcut` events for command/control/option chords, Escape,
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
The [ordinary hosted entry](../examples/window/hosted.blood) constructs its catalog and calls
`clots.asset_preflight_exit(catalog)` before starting its mailbox. On the compiled
`--validate-assets` command with a nonempty catalog, the shared function validates immutable
bytes with the pinned decoder and returns the exit code instead of running app-owned host
code or opening a window. On normal startup it returns None and does not decode. Hand-authored
hosted entries should run the same preflight before starting workers; the later
`run_window` fallback alone cannot avoid an already executed constructor.
Standing-stream apps with packaged images remain explicitly unsupported.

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
app check size 900 600 theme light hover "Done: Buy milk" press "Remove Buy milk" resize 600 400 png todo.png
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
text scrolls sideways; Enter has no implicit action on another control. `multiline: true` allows newlines, wraps at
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
label, never the value. The value is still the field's text. Empty fields use the theme's muted text color for the placeholder in both themes.

Input-method marked text is only displayed until it commits. Its choice goes to the field
where the composition started, even if focus has already moved elsewhere.

The native editor retains a half-typed composition through an app value
update, moving its mark to the end of a new app value. A subsequent commit
appends the chosen text once. Native composition, focus and editing are
checked directly in the UI tests.

Cmd+A, paste or undo during preedit can discard the half-typed word. Commit
that word first if you want to keep it.

## Lists

Lists retain every logical row, whether visible or clipped by a scroll view.
Row identity and editor state do not depend on the viewport. Tab navigation
can reveal controls outside it, and accessibility retains reachable rows.
Use ordinary list mount, insert, moveBefore and remove edits; there is no
separate virtual list policy or resident-row engine.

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
