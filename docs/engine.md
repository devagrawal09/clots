# One RX engine

## One path

Generate by RX operation and element. No app names, field conventions, counts, alternate list
writers or special hosts. No optimization before notes and tracker run. At each milestone compare
frames with Solid 2.0.6 after each click, input and reply; vary names, order, component boundaries,
extra lists and handlers. An independent reviewer checks for shape tests and runs unseen apps.

## Reader

Keep the RX commit in `frontend/pins.json`. Use its `loadModules` and `checkModules` for the AST,
resolved identities, reads and writes. Run TypeScript on `projectModules` with the RX prelude and
Solid JSX types; take declaration types and call signatures from the checker. Projection lines are
not expression IDs: follow lexical bindings, type arguments and narrow guards during lowering.
These are internal RX APIs; run type and frame checks before changing the pin. The generator and its Blood runtime are about 3.4k lines.
Only `.rx` is an input. Retire TSX and eval with the old plan. Refuse runtime eval, DOM handles
and browser drag payloads by name: no native executable body or equivalent host object.

The typed plan keeps scoped definitions, structured types, ordered expressions, statements and
markup. Preserve ordinary vs functional writes, initial value vs standing question, projection key,
callback vs action, and host result types. Normalize methods to their operations, not patterns of
writes. `find` can yield a missing value. RX values use tags inside the engine; `Option<T>` is the
host representation. `?.` guards a chain and `??` evaluates its right side only for null or
missing. Absence is not loading or failure.

## State and updates

Expand each component site into its enclosing region. Value props are caller reads; callbacks and
children keep caller bindings. Root, conditional arms and rows each own state, memo caches, last
sent holes and children. Slots carry generations. One declaration inside a row gives one value per
live occurrence. Refuse `recursive-component` for now. Later compile a recursive site as a separate
region constructor instead of expanding it. Store its child by handle, so state has finite size.

1. Check the displayed revision, generation, binding and disabled state. Copy event data. Run Blood
   statements in source order. Reads see committed state; functional setters see prior draft writes.
   `let`, `if`, `return`, action calls and prop callbacks share a turn. Return exits the current body.
2. Publish final writes together. One rule for lists: store the new value, then match occurrences
   by RX identity. Test equivalent writes with different spellings. Keep record handles across moves;
   spread builds a new record. Scalars match by value and occurrence. Only a declared projection key
   reconciles new records by field, including successful awaited lists. Within each retained parent,
   nested lists use that same key field; missing keys pair by position, not by a different field.
   Moving to a different parent starts a new lifetime. Removal destroys state; re-entry starts fresh.
   A held branch or row initializes its local sources when the change creates it, not on the reply that reveals it.
   An untracked initializer sees the turn's signal writes but not memo updates still queued behind its creator.
3. Track changed sources. Recompute a memo only if an input it **actually read last time** changed;
   record taken branches and field reads, replacing them at the next evaluation. Checking a superset
   is fine; rerunning a record-producing memo unnecessarily is observable. Settle in dependency order.
4. Walk from the root, including all siblings. Apply guards and reconcile each list before descendants.
   Compare every reached hole with what was sent, then commit one tape. Later, changed locations can
   narrow the walk without changing evaluation. No identity routing or sparse drafts yet.
5. `Loop.turn` publishes layout, drawing, hit tests and accessibility. Retry delivery without rerunning
   handlers. Rebuild from model on failure. Test hostless with `host: 0` and read Records, not caches.

Rows and Show ports nest and share anchors (`before_local`, then hole order). Layout needs one scene
root and one root per physical row: use a document root and move sibling roots as one logical group.
Gate ranges without static roots on the nearest container. Keep text, style and form values in holes.

Adjacent text and expressions form one label. Plain inline markup inside prose, such as
`<p>Hello <b>you</b></p>`, contributes text to that same line. This does not simulate a browser’s
font cascade. Explicitly styled inline boxes, controls and component boundaries keep their own
layout. String indices and slices count UTF-16 units. At the UTF-8 display boundary an unpaired
surrogate becomes the replacement character.

## Admitted with no native effect

`class` and `data-*` are web metadata. They do not select CSS, change layout, name a control or route native events. Write native styling explicitly in `style`.

## Controls, style and host

Import `{ theme }` from `"clots"`. Use RX `style={{ pad: 8, gap: 4, radius: 6, bg: theme.surface, hoverBg: theme.accent }}`.
Names and values follow Blood Box/Style: w, h, gap, align, justify, pad, min/max sizes, bg, hoverBg,
pressedBg, border, borderWidth, radius, color, font, opacity. Evaluate like other attributes, use the
light/dark theme, name unknown fields in errors. No CSS, JSON sheet or invented toolkit features.

| Style | Meaning |
|---|---|
| `direction: "row"` or `"col"` | Child layout; every container defaults to a column. |
| `font: 16` or `font: { size: 16, face: "bold" }` | System font in points. Face defaults to `"regular"`. |
| `scroll: true` | Vertical scroll container. |
| `w`, `h` | A number in points, `"fill"` or `"hug"`, as in Blood. |
| Sizes, min/max sizes, gap, padding, radius, border width, font size and opacity | A missing, negative, NaN or infinite value (including overflow to f32) leaves the property unset. Zero is valid. Finite opacity above 1 is clamped to 1. |
| Optional style values | `undefined`, including an out-of-range list read, leaves the property unset. |

```rx
<div style={{ direction: "row", gap: 8 }}> ... </div>
<div style={{ scroll: true, h: "fill" }}> ... </div>
```

A disabled fieldset exempts the first direct legend actually reached, even through a component, slot, branch or row.
A button inside a form submits by default. Clicking it, or pressing Enter to activate the default button, publishes the click handler’s writes before the submit handler reads them. Canceling the click or removing or disabling the submitter prevents submission. Without a submit button, Enter in a single-line input submits only if it is the sole blocking field; Enter in a textarea inserts a line break.

The current button type controls activation, including changes made by the click itself. Constants behave like literals.
Reset is refused by name, as is a dynamic type whose checked domain does not rule out reset.
A textarea's plain or interpolated children supply its default while pristine; an explicit value takes priority.
Use a text expression rather than nested markup or control flow as a textarea child.
A text control’s `value` is a DOM property, not interpolated RX text: missing means an empty field, and other admitted values use JavaScript string conversion. The pinned view types reject literal `null` on `value`, and `null`, `""` and unknown button type strings on `type`. An omitted or `undefined` type and the legacy `menu` spelling default to submit.

A checkbox toggles even with no handler, and a handler that leaves the model unchanged does not by itself undo the toggle. A text field without an input handler can keep a local edit until the app writes its value again.

An `onInput` handler does not exclude a field from its template's binding group. After an edit the local draft and the app's accepted value can differ.
When any attribute in a compiler binding group reruns, every dynamic `value` and `checked` in that group is assigned again from its expression. A plain field read uses the published value even while a newer value is held. A visible guess or a `latest` read ahead of publication can rerun the group when a held input changes.
The pinned Solid compiler determines the groups. The generator reads its DOM
binding effects and source maps, not the rendered screen; unplaceable field
props are refused by name. This grouping can change with the compiler. The
`form-rules/templates` check compares adjacent fields, separately expanded
components, conditional boundaries and row lifetimes against Chromium.

### Accessibility roles

A statically known role uses the same mapping as a literal. A genuinely dynamic role is refused as `dynamic role`.

| Authored ARIA role | Native role |
|---|---|
| `group`, `grid`, `list`, `listitem` | `Group`, `Grid`, `List`, `ListItem` |
| `heading`, `img` | `Heading`, `Image` |
| `button`, `textbox`, `switch`, `radio` | `Button`, `TextField`, `Switch`, `RadioButton` |
| `dialog` | `Dialog` |

Native `ScrollView`, `Label` and `Embed` have no equivalent authored role token here.
`none` and `presentation` omit the element's own accessible role, not its children. Interactive or globally ARIA-named elements retain their ordinary role. Collections that need inherited presentation on owned children are refused by name.
Landmark roles on containers are `banner`, `complementary`, `contentinfo`, `form`, `main`, `navigation`, `region` and `search`.
Unsupported roles are refused by token, including `link`, `tab`, `tablist`, `tabpanel`, `menu`, `menuitem`, `checkbox`, `combobox`, `option`, `progressbar`, `separator`, `table`, `row`, `cell`, `tooltip` and `alertdialog`.
The role of a native checkbox control is `Switch`; this is distinct from asking for a `checkbox` override on another element.

`aria-label` supplies an accessible name. `aria-hidden` excludes the subtree from accessibility without hiding its pixels or preventing input. Chromium can reject hiding a focused subtree for the rest of the ancestor’s lifetime. Boolean `aria-pressed` is admitted on buttons. Mixed and non-button uses are refused by name.
Other `aria-*` attributes, including `aria-labelledby`, `aria-describedby`, `aria-expanded`, `aria-disabled`, `aria-current` and `aria-live`, are refused by name because their states or relationships are not implemented natively.

### Accepted accessibility differences

These mappings are recorded separately by the gate, not counted as Solid matches.

- Until the native role ABI supports `alert` and `status`, their visible text remains accessible under its ordinary element role but has no live-region announcement.
- Structural containers such as `nav`, `main` and `role="region"` keep native `Group` semantics with their explicit names but no web landmark announcement (landmark elements and landmark roles on containers only).
- Boolean `aria-pressed` on buttons updates native selected state, not a pressed announcement.

### Handlers and effects

A field handler can copy `e.target.value` or `e.target.checked`, just like `currentTarget`.
A container's target can be a different element. Clots refuses that read by name.

`effect (a, b)` runs after the first settled screen and when a listed value changes; `$0` and `$1` are its inputs.
Its writes start a new change. Cleanup runs before the next apply or when the owning component or row leaves.
Disposals commit in the same creator queue order as mounts, unwinding the creator’s parked children and each owner’s registrations in stack order before live effects run.
Direct prelude `log(...)` in imperative bodies records its scalar arguments in source order, including
returned cleanup bodies. Structured values and spreads are refused by name until their full RX
snapshot semantics are supported. Apps declaring imported host functions and using the prelude log
are refused by name until those outputs have a shared ordered delivery path. The native window writes messages to standard error once per
route or emit, independently of tape delivery retries. The UTF-8 output uses the ordinary text
boundary's replacement policy for unpaired surrogate units; the log comparison retains UTF-16.
Each flush queues subscribers in registration order within increasing dependency and creator heights; a hold appends these queues in adoption order, and the landing flush runs its own notifications before those saved queues, delivering a changed effect only once at its first position.
A store replacement removes missing keys before writing the replacement’s own keys in enumeration order (indices before array length). Those writes feed the same queue as individual field writes.
A source contributes no height. A memo contributes its own height plus one,
as does the computation that creates an owner. Solid 2.0.6 creates rows in a
map computation; its Show computes the condition, then truth, then the active
branch. Moving an owner does not re-register its reads. A separate full walk
checks the entire set of changed owner/site pairs against the jobs before
publication settles; missing a subscription is an assertion failure.

A whole store reads every field. In computed lists the same row counts as equal; different rows compare by contents.
[Store effects](../tests/engine/effects/stores/README.md) and whole-store `latest` use RX runtime `00d07749` for comparison because the pin misses Solid 2.0.6 store snapshots.

`ref={bind}` passes a handle you can store or pass on. Buttons and fields have `focus()` and `blur()`; text fields also have `select()`.
Commands on disabled, hidden or stale handles do nothing. Other DOM properties and methods are refused by name.

### Writing a native host

In the entry's directory, put the imported declarations in `api.d.rx` (import `"./api"`)
and the implementation in **`host.blood`**, beside the entry `.rx`, not in the build
output. If there are no host declarations, write no adapter. For example:

```rx
export pure fn readTitle(): Promise<string>
export fn writeTitle(title: string): Promise<void>
```

Use `namespace clots_app`, a public `Host`, and one public method **under the
exported name**, not its local import alias. If `host.blood` has `Host.open`, the
runner calls it once on the worker before the first call; otherwise it uses `Host {}`
(give all fields defaults in that case). The optional constructor takes the result of
Blood's `std.sys.home_dir()` at startup. `std.sys.Env` itself is not shareable across
threads. If `open` is already an exported RX operation it remains an ordinary method,
not a constructor. The example chooses its own macOS Application Support subfolder;
a relative path could resolve under `/` when opened from Finder.

The first parameter is `mut host: Host`; the others follow declaration order. Return a
plain `Result`, not a future, callback or request ID. This complete text-file example
uses Blood v0.0.25's filesystem service:

```blood
namespace clots_app

pub struct Host { priv dir: str }

pub fn Host.open(home: Option<str>) -> Host {
    let .Some(base) = home else { return Host { dir: "" } }
    Host { dir: std.path.join(base, "Library/Application Support/TitlePad") }
}

pub fn Host.readTitle(mut host: Host) -> Result<str, str> needs { std.sys.Fs } {
    if host.dir.is_empty() { return .Err("home unavailable") }
    let path = std.path.join(host.dir, "title.txt")
    let text = std.sys.Fs.read_text(path) catch {
        std.sys.IoError { kind: std.sys.IoKind.NotFound, .. } => return .Ok("Untitled"),
        _ => return .Err("cannot read title")
    }
    .Ok(move text)
}

pub fn Host.writeTitle(mut host: Host, title: str) -> Result<(), str> needs { std.sys.Fs } {
    if host.dir.is_empty() { return .Err("home unavailable") }
    std.sys.Fs.make_dir_all(host.dir) catch { _ => return .Err("cannot create folder") }
    let path = std.path.join(host.dir, "title.txt")
    std.sys.Fs.write(path, std.bytes.of_str(title)) catch { _ => return .Err("cannot save title") }
    .Ok(())
}
```

The runner provides `std.sys.Fs` and `std.sys.Clock`; omit `needs` if neither is used.
Relative paths are resolved from the process's working directory. `read_text` checks
UTF-8. `Fs.write` syncs a temporary file, renames it over the destination, then syncs
its directory. A late sync failure can return an error even though the complete new
file has already replaced the old one. Read it back before assuming a rollback.
Choose a writable path, create
its parent first, and decide separately what to do on first run. Don't turn a corrupt
or unreadable file into an empty successful result. Catch I/O failures and return
`.Err(message)` so RX can handle them; `.Ok(value)` resumes the successful path.

| RX value or resolved promise | Blood type |
| --- | --- |
| `number`, `boolean`, `string`, `void` | `f64`, `bool`, `str`, `()` |
| array of `T`, optional `T` | `Vec<T>`, `Option<T>` with `.Some(value)` or `.None` |
| record | generated public struct with typed fields |

For exact names run `node --conditions=browser scripts/build-app.mjs path/to/app.rx --print`
after `sh scripts/setup.sh`. Inspect `pub struct …`, `pub enum HostCall` (argument types)
and `pub enum HostReply` (`Result` types). Do not redeclare generated types. Names start
with the capitalized method and `Arg1`, `Arg2`, … or `Result`; `Item` descends into an
array, `Some` into an option, and a capitalized field name into a record. For example,
`loadNotes(): Promise<{ id: number; title: string }[]>` returns
`Result<Vec<LoadNotesResultItem>, str>`. Clone borrowed strings retained in `Host` or
returned from it. Build with `node --conditions=browser scripts/build-app.mjs path/to/app.rx OUT`
(empty output directory; set `BLOOD_BIN` and `BLOOD_SRC` first). Blood checks every signature.

`OUT/app check --help` lists the commands without opening a window. `press`, `hover` and
`focus` take the exact accessible name from `tree`, not a substring of visible text.
Run `HOME="$(mktemp -d)" OUT/app check settle tree` on a machine with an offscreen window backend to
inspect the first settled frame without opening a visible window. `settle` waits up to
five seconds per outstanding reply, including requests launched by earlier replies;
put it after a save to inspect the outcome. Reuse the same temporary `HOME` to check persistence without touching real files. A plain `tree` never waits for a slow host.

In `check` only, more than 512 updates in a row without the app going idle is reported as a possible focus loop, also when they come from host replies and no ref or effect is involved. A normal window keeps running and polls for input between batches.

One background thread creates a single `Host` for the window and runs one call at a time
in launch order: a second save starts only after the first method returns, even if its
caller has already left the screen. No mutex, thread, queue, or wake code belongs in
`host.blood`. Closing stops UI callbacks and allows five seconds **total** for running
and queued methods; if a method is stuck the process exits with status 124. A successful
return should mean the write has completed, not merely been scheduled.

Generate typed request and reply variants from host signatures, e.g. `Save(Call, f64, str)` and a
matching success or failure; the runner owns queues and wake notifications.
An immediate data reply still follows the first loading frame. Ignore obsolete question versions;
resume every live action at its own await, with captured locals, catch target and change ID.
An untracked `latest` read joins held truth only inside an already open transaction (for example, after launching an action); a plain click or submit that copies it to an unrelated source publishes immediately.
Traversing a held path for a nested write joins the change; ordinary writes in the joined group stay hidden until its last wait ends.
Overlapping changes to the same slot join too; unrelated changes proceed. A write equal to the published value starts no hold. The pinned signal setter joins an existing hold before testing equality; an individual store property compares the draft first, so two actions assigning that property the same value can settle separately.
While a memo has a staged branch, its new reads and previous published dependencies coexist until landing. A write reaching either joins the hold; ordinary reads still see the published value, while a functional updater receives the draft.
`latest` reads a memo's held inputs without replacing the published memo.
Repeated reads share the result, including record identity when the same inputs commit.

The pinned RX runtime can choose the wrong row when an indexed write crosses a
pending reorder. In `actions/held/held-list-move.rx`, the first reply leaves all
badges unchanged. The second publishes `3:X`, `1:-`, `2:-`, despite the search
for id 1. Native preserves both the timing and the pin's row choice. Recheck
that choice when updating RX for W-7; it is not a recommendation to rely on it.

Keep committed state, held truth and visible guesses separate. Functional guesses compose on displayed values. Remove guesses
and reveal truth with catch writes at settlement. Rejection does not undo plain writes.
While a memo has a staged branch, the held pass keeps its actual input links alongside the published dependencies until landing. A write reaching the staged pass joins the hold: a plain read still sees the published value, while an updater receives the draft.
`latest` reads held values and `pending?` tests for a dependency refresh of a standing question.
More general pending propagation and `affects` are planned. Loading catches first suspension,
then keeps content on refresh. With `loading on(key)` a new run of the key expression reopens the fallback while waiting (even if its result repeats),
unless an ordinary outside reader holds the change. The child keeps its state while out of view.
Errors reach the nearest boundary with their frame and remain through retry until recovery.

### Host turns and action settlement

These rules follow the pinned RX `question` and `action` runtime over Solid 2.0.6, not the
identity of a host method or a row in the UI.

- **Launch:** A standing `await` publishes its loading frame before an immediate reply can supply the value (Notes frame 1).
- **Refresh:** A refresh starts a new request and supersedes only the preceding answer to that same question, not any action awaiting the same method.
- **Retry:** A failed question displays the nearest error fallback, and a retry leaves that fallback mounted until a successful answer replaces it (Notes frames 2–4).
- **Ownership:** The host receives copied typed arguments and a request ID; the app thread consumes its success or error as another turn, never by re-entering the launching handler.
- **Execution:** One background thread owns the single mutable `Host` and calls its plain `Result` methods in launch order, one at a time, returning replies by wake without running host code on the UI thread; the engine still accepts independent replies in any order.
- **Closing:** Once the window closes no more handlers run, and the process gives the worker five seconds total to finish running and queued calls before exiting even if a method never returns.
- **Suspension:** Each action runs to its next `await` and saves its own continuation, lexical bindings and catch destination, just as an RX generator yields to Solid.
- **Delivery:** Resume by request ID exactly once in reply order, even when two invocations share arguments or the originating control no longer exists.
- **Truth:** An ordinary write in a suspended change is held until settlement, and rejection does not undo ordinary writes made before the throw.
- **Visibility:** An optimistic write publishes immediately on the displayed layer, and a functional guess applies to the preceding displayed guess rather than to held truth.
- **Joining:** Changes which share a pending write or meet through dependent computation settle together, while an unrelated write can still publish (compare Notes frames 10 and 15).
- **Rebasing:** On resumption a functional truth setter uses the current truth draft, including earlier resumed setters, so a map over a deleted item cannot restore it.
- **Failure:** A rejected call enters the matching RX catch with the error and continues after that block, rather than dropping the action or replacing its other writes.
- **Settlement:** When the last wait of the joined change ends, discard its guesses and reveal truth, including catch writes, in one retained frame (Notes frame 16).

## Checks

The universal renderer invokes the RX handlers directly, including Retry. It cannot check DOM
click delegation, bubbling or whether the browser suppresses a disabled control. Before each seal,
run `npm run record --prefix examples/notes` in Chromium and compare `recording.txt` byte for byte
with the checked-in reference. Apply the same browser gate to the tracker when it migrates.
`node --conditions=browser tests/engine/web-views.mjs` checks that native styling leaves the
reference code unchanged. Both builds require one Solid and one signals package, with exactly one
renderer: `@solidjs/web` in the browser or `@solidjs/universal` headless.

`npm ci --prefix tests/engine` then `node --conditions=browser tests/engine/check.mjs` compares
published text, names, disabled state, row lifetimes, style values and theme after every step
in light and dark. `tests/engine/operations.mjs --native` compares the enabled operation table
with JavaScript, Solid and native values. `tests/engine/derived/check.mjs` checks writable
`source x = expr` derivations across edits, delayed host replies, retry and refresh. Board identity and Groups previously depended on a constructed
variant or hand-edited plan; all four list inputs are now checked RX files. Groups declares the key
required by RX for its map to fresh records. After M5 restore the 100 vs 10,000 row work-count check;
it is deliberately not a gate while the app walks from the root.

The [mutation checks](../tests/engine/mutations.md) list the distinguishing frames and rejected
events. Use `node --conditions=browser tests/engine/notes.mjs all > notes.json` and
`node --conditions=browser tests/engine/native.mjs examples/notes/app.rx notes.json`. The former
records the 18-, 50- and 96-step Solid traces. The latter replays the first against the native
loop. Append `m3` for the editing trace or `m4` for the full saving and failure trace.
`tests/engine/chromium-ax.mjs` checks control names, lifetimes and linked label clicks against Chromium.
`tests/engine/hosted-presentation.mjs` compares authored styles against native light and dark output for all three traces and the controls fixture.
`tests/engine/disk/check.mjs` runs the [real mailbox and restart tests](../tests/engine/disk/README.md) in temporary homes.
The pinned RX runtime has a known bug in nested functional writes: a setter
at a nested path can receive the wrong prior value. Do not rely on that
browser behavior as the specification for a native functional update.

For effect, ref, lifetime and selection comparisons, run:

```sh
trace=$(mktemp)
node --conditions=browser tests/engine/admission/chromium.mjs
node --conditions=browser tests/engine/admission/check.mjs
node --conditions=browser tests/engine/form-rules/check.mjs
# Accepted preedit difference: check each platform separately, not for parity.
node --conditions=browser tests/engine/preedit/native.mjs
node --conditions=browser tests/engine/preedit/chromium.mjs
node --conditions=browser tests/engine/actions/held/check.mjs
node --conditions=browser tests/engine/actions/held/check.mjs --drop-wait
node --conditions=browser tests/engine/effects/chromium.mjs > "$trace"
node --conditions=browser tests/engine/effects/native.mjs "$trace"
```

## Milestones

1. One-file typed reader, values, list replacement and identity, branches, callbacks and sync functions.
   Build todo and list examples through the CLI, compare with Solid and delete `scalar*` and `plain-*`.
2. Modules, memos, search, sorting, keyed projections and styles. Compare notes through immediate replies.
3. Controlled fields, checkbox, submit, disabled and focus. Native multiline work runs in parallel in `ui/`.
4. Delayed requests, errors, overlapping saves and guesses. Compare all 96 Notes frames.
5. Tracker through the same host and entry. Remove `core/`, old generator, old reader, TSX/eval,
   composed sheets, JSON styling and tracker commands. Rerun examples and unseen checks.
