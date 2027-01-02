# One RX engine

## One path

Compile RX directly to Blood's retained native UI. No browser semantics are a compatibility target.
Specify the behavior of each primitive, then test the native app through its real event and frame
publication path. No app names, counts, or private test conventions in lowering.

## Reader

Keep the RX commit in `frontend/pins.json`. Use its `loadModules` and `checkModules` for the AST,
resolved identities, reads and writes. Run TypeScript on `projectModules` with the RX prelude and
Clots native view types; take declaration types and call signatures from the checker. Projection lines are
not expression IDs: follow lexical bindings, type arguments and narrow guards during lowering.
These are internal RX APIs; run type and frame checks before changing the pin. The generator and its Blood runtime are about 3.4k lines.
Only `.rx` is an input. Retire TSX and eval with the old plan. Refuse runtime eval, browser objects
by name: they are not native values.

The typed plan keeps scoped definitions, structured types, ordered expressions, statements and
markup. Preserve ordinary vs functional writes, initial value vs standing question, projection key,
callback vs action, and host result types. Normalize methods to their operations, not patterns of
writes. `find` can yield a missing value. RX values use tags inside the engine; `Option<T>` is the
host representation. `?.` guards a chain and `??` evaluates its right side only for null or
missing. Absence is not loading or failure. An indexed read of a checked record with an unproven
key has unknown, not implicit any, in the checked projection. A known field key retains its precise
type. Display unknown with `str`, or narrow it with an actual supported RX check (for example literal
equality or a checked key before indexing); using unknown as a concrete number/string without such
a check is rejected. General `typeof` guards are not in the pinned RX grammar. This changes no
runtime record lookup. Array and string bracket reads are checked as optional unless the
checker proves an exact tuple slot, and required consumers need an actual guard or default.
Guard the indexed value before a nested write. Ordinary numeric bounds comparisons do
not in general narrow a repeated indexed read. The native missing-value behavior is unchanged.

For collections, `list.reduce(callback, initial)` visits items in list order, passing the accumulated
value, item, index and input list. The explicit initial value is evaluated once, including for an
empty list; an unseeded fold is refused by name. `list.flatMap(callback)` appends each scalar
result or spreads a returned list exactly one level. Returning an empty list emits no items; a nested
list remains nested. Like map/filter, both collect actual reactive reads and respect draft reads.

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
   A loop reading an explicitly keyed declaration (or a prop resolving to that declaration) retains
   logical row authority independently of a replaced source-backed record. The record remains
   owned by its source; the row's private input slot follows the current record, without mutating
   a captured old alias. Equal keys consume old occurrences left-to-right, missing record keys
   match position only, and non-record values retain ordinary value/occurrence identity.
   The captured owner key survives preparation and publication; current native bindings use full
   generation identity, not a never-recycled numeric slot. When an actual backed record changes
   a retained row's standing question input, stage that input before reconsideration and retain
   committed content until its newest answer. This does not introduce general key inference
   through arbitrary expressions or change unkeyed matching.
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
Gate ranges without static roots on the nearest container. Keep text, style and field values in holes.

## Native primitives

This branch replaces authored HTML and DOM-like handlers; there is no compatibility mode.
All visible text is explicit, all controls have fixed native roles, and names and events belong
to the control that consumes them.

| Primitive | Required properties | Optional properties |
|---|---|---|
| `box` | children may be native views | style, disabled, label (accessible group name) |
| `text` | value: string | style |
| `button` | label: string, onActivate: () => void | style, disabled |
| `field` | label: string, value: string, onEdit: (value: string) => void | style, disabled, multiline (boolean literal) |
| `toggle` | label: string, checked: boolean, onToggle: (checked: boolean) => void | style, disabled |
| `dragHandle` | label: string, payload: string | style, disabled |
| `dropTarget` | label: string, onDrop: (payload: string) => void | style, disabled |
| `image` | source: string, label: string, style: {w: number, h: number} | none |
| `stack` | sole root layout, native children | style: literal `{w:"fill",h:"fill"}` |
| `dialog` | label: string, onDismiss: () => void, sole direct conditional arm in root stack | native children |

```rx
source title := "Draft"
source done := false
<box style={{ gap: 8 }}>
  <text value={title} />
  <field label="Title" value={title} onEdit={value => { title := value }} />
  <toggle label="Done" checked={done} onToggle={value => { done := value }} />
  <button label="Clear" onActivate={() => { title := "" }} />
</box>
```

A button's visible label is its accessible name. A field or toggle's explicit label is its native
accessible name, not a synthetic neighboring text node. Application state is authoritative: an editor
proposes its full value, the callback decides what to write, and the published field accepts or
rejects that proposal even when the model remains unchanged. Toggle activation proposes a boolean;
unchanged model state stays unchanged. A disabled box disables descendant controls; disabling a
control suppresses activation through native routing. Enter and Space activate a focused button
or toggle; single-line Enter has no implicit action on another control, while multiline Enter edits
text. There is no implicit form submission, event
target, DOM ref, ARIA role/relationship inference, global name lookup or HTML content normalization.
Drag handles and drop targets are dedicated native, nonfocusable leaves; neither is an ordinary
button or a generic pointer event. A primary pointer down captures the exact live source and its
string payload; move publishes no application action. A primary release over the current visible
native drop target delivers the payload once, with both live authority checks. A retained same-key
row can move without losing the source. Retired, detached, rebound, disabled or payload-changed
sources cancel the gesture even if later restored; Escape and blur cancel too. A disabled explicit
target does not fall through to a lower overlapping target. The hit model is native clipped
interaction geometry, not arbitrary paint occlusion. A current target may be acquired at release
after an earlier target was retired. Write domain data in the callback and author ordinary
keyboard move controls separately. No external/OS drag, arbitrary payload, movement callback,
automatic scroll or browser compatibility is provided.

An explicit root `stack` is a full-viewport native layer, not CSS positioning. One directly
conditional `dialog` declaration may create a centered full-size backdrop with native Dialog
role and explicit dismiss callback for unmodified Escape (an active drag or editor composition
may consume it first). No implicit backdrop dismissal. The background stays retained but loses
active input and accessibility authority. Opening cancels an old grip/drag, retires unaccepted
composition without changing committed text, and focuses the first displayed eligible dialog
control if any. Tab/reveal stays within the active subtree. Closing restores only the exact
still-live, eligible, displayed prior focus; a remounted matching control is not the same
lifetime. No arbitrary nested/parallel dialogs, portal, manual overlay style, or generic
shortcut/focus management. See [native modal verification](../tests/native-dialog-contract/README.md).

The packaged image leaf is noninteractive; its explicit label uses the native Image accessibility
role. Use a string key from the app's `image-assets.json` mapping to a bounded app-relative regular
file, e.g. `<image source={chosen} label="Photo" style={{w:120,h:120}} />`.
The build embeds immutable local bytes and validates them with the actual pinned Blood decoder
before reporting success. For ordinary typed host apps, the shared asset preflight runs before
starting the mailbox or constructing its Host; validation does not execute app-owned host code.
Host replies may select packaged string keys, not supply image bytes or paths. Standing-stream
apps with packaged images are refused by name. Static build source/manifest files must be trusted
and stable; this is not a race-proof sandbox. No URL, runtime filesystem image resolution,
arbitrary media or animation. Centered contain preserves aspect ratio.
A missing dynamic key or invalid dynamic dimension produces visible/AX unavailable state with
no selected texture. Invalid dimensions use an explicit bounded 120×32 placeholder; an ordinary
valid change can restore the image. Literal unknown asset keys are refused. Direct malformed
native tapes still refuse atomically. See [Gallery](../examples/gallery/README.md) for bounds and
actual measured controls.

The leaf primitives cannot have children. Native view children can still be components, slots,
conditional regions and lists.

Unsupported element and property names are rejected during reading. A checked string value is required;
use `str` explicitly for numeric interpolation. A checked string `+` uses ordinary
string conversion (lists recursively join with commas); `str(list)` and
list interpolation use JSON instead, and `join(separator)` is explicit. The reader reuses the pinned RX syntax and semantic
checker, but supplies its own JSX type namespace and no DOM library. The upstream compiler packages
remain present because the pinned projection module imports them; no DOM compiler execution or
source-map recovery is used in native generation.

## Styling, effects and host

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
<box style={{ direction: "row", gap: 8 }}> ... </box>
<box style={{ scroll: true, h: "fill" }}> ... </box>
```

### Handlers and effects

`effect (a, b)` runs after the first settled screen and when a listed value changes; `$0` and `$1` are its inputs.
Its writes start a new change. Cleanup runs before the next apply or when the owning component or row leaves.
After publication, sample listed inputs for each live owner. A new or changed settled sample
schedules one apply. Pending samples retain the last delivered effect. Cleanup is called once before
that effect reapplies or on removal of its owner. Moving a retained row is not disposal. Removed
owners are cleaned up before new applies; no order among independent effects is a public contract.
Their writes start another change and can lead to another settled pass.

A whole store reads every field. In computed lists the same row counts as equal; different rows compare by contents.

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
a relative path could resolve under `/` when opened from Finder. An app with standing
streams uses the distinct typed launch-context constructor documented below.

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

For exact names run `node scripts/build-app.mjs path/to/app.rx --print`
after `sh scripts/setup.sh`. Inspect `pub struct …`, `pub enum HostCall` (argument types)
and `pub enum HostReply` (`Result` types). Do not redeclare generated types. Names start
with the capitalized method and `Arg1`, `Arg2`, … or `Result`; `Item` descends into an
array, `Some` into an option, and a capitalized field name into a record. For example,
`loadNotes(): Promise<{ id: number; title: string }[]>` returns
`Result<Vec<LoadNotesResultItem>, str>`. Clone borrowed strings retained in `Host` or
returned from it. Build with `node scripts/build-app.mjs path/to/app.rx OUT`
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
An untracked `latest` read joins held truth only inside an already open transaction (for example, after launching an action); a plain activation that copies it to an unrelated source publishes immediately.
Traversing a held path for a nested write joins the change; ordinary writes in the joined group stay hidden until its last wait ends.
Overlapping changes to the same slot join too; unrelated changes proceed. A write equal to the published value starts no hold. The pinned signal setter joins an existing hold before testing equality; an individual store property compares the draft first, so two actions assigning that property the same value can settle separately.
While a memo has a staged branch, its new reads and previous published dependencies coexist until landing. A write reaching either joins the hold; ordinary reads still see the published value, while a functional updater receives the draft.
`latest` reads a memo's held inputs without replacing the published memo.
Repeated reads share the result, including record identity when the same inputs commit.

Keep committed state, held truth and visible guesses separate. Functional guesses compose on displayed values. Remove guesses
and reveal truth with catch writes at settlement. Rejection does not undo plain writes.
While a memo has a staged branch, the held pass keeps its actual input links alongside the published dependencies until landing. A write reaching the staged pass joins the hold: a plain read still sees the published value, while an updater receives the draft.
`latest` reads held values and `pending?` tests for a dependency refresh of a standing question.
For a named standing question, pending? reads its own ordinary verdict
signal, not the retained data or its hold. A first answer may be unavailable
or have an explicit first value; after an answer, dependency-driven work
exposes true even if the accepted value is an error, while an explicit
quiet re-ask exposes false even when it transfers a held ordinary change.
Accepted success or failure clears the verdict independently of data
equality. The probe is not an ordinary reader for loading re-arm; ordinary
data reads retain their existing hold policy. An admitted composite
`pending?` read has its own probe scope, observing unanswered and held
actual reads without propagating their failure/loading or ordinary holds.
`pending? peek(value)` acquires a probe-lane dependency; an enclosing
`peek(pending? value)` instead samples the verdict without a dependency.
On a seeded standing question, composite status observes a real held
first-value request even when the named verdict and ordinary waiting
are false. Direct named nonstanding/derived/member verdicts, general
path-specific pending propagation and `affects` remain limited/planned. Loading catches first suspension,
then keeps content on refresh. With `loading on(key)` a new run of the key expression reopens the fallback while waiting (even if its result repeats),
unless an ordinary outside reader holds the change. The child keeps its state while out of view.
Errors reach the nearest boundary with their frame and remain through retry until recovery.

A standing one-shot question with a checked literal-based first-paint expression
(`await e -> v`, RX R-7) stores that initial value without fabricating a host
answer. A changed question can hold its input while the first value remains
available and its exposed pending verdict is false; only a real accepted
success or failure ends first paint, even when the answer equals the seed.
Quiet retry never reinstalls the seed, stale replies remain inert, and
explicit loading re-arm retains its ordinary policy. The initial expression
uses the normal value emitter. Forms with bindings or calls in the default
are named `await-first-paint` refusals pending a dynamic initializer contract;
stream defaults retain the existing `await-stream` refusal. This does not
implement broader composite/derived pending verdict propagation.

An ordinary imperative snapshot of a failed named value raises its failure at the read
(RX R-f-7). Blood's checked failure path transfers control to the enclosing ordinary
RX statement or expression catch, including a read in a called function or a host
argument. Earlier writes remain subject to the original action settlement; later
expressions, writes and host dispatches on the failed path do not run. A committed
value during a quiet refresh remains available to an ordinary snapshot. The explicit
imperative latest and peek reads carry failure, while pending? is a verdict, not a
failed snapshot. The graph's ordinary failure values and reactive catches retain
their own read protocol.

An ordinary graph memo records the first unavailable operand in lexical order
(pending or failed) separately from its ordinary tracked input edges. Catch
consumes only its own first failure, while pending escapes it. A later pending
operand cannot hide an earlier caught failure, nor a later failure overtake
an earlier pending operand. Ordinary tracked dependencies still invalidate
when their availability changes even if their value stays equal; a sampled
`peek` adds no such edge. An initial pending sample persists until an independent
tracked input reevaluates the memo. Other ordinary dependencies may still cause
that reevaluation: an earlier unavailability does not discard their edges.
Unhandled sampled errors are retained and rooted like values. The finite
contract does not establish all speculative/latest availability orderings,
composite pending verdict or held publication (see current limits).

An explicit action whose failure is not caught is refused by the pinned checker.
For an admitted plain callback or effect apply, an uncaught named snapshot failure
ends the current imperative invocation and retains earlier ordinary writes for
publication; native event admission is not a claim that its body succeeded.
This follows the observed pinned interpreter run semantics, without specifying
external error reporting or panic handling. An effect's delivered input is not a
new named snapshot read. Typed catches, finally, explicit throw and the complete
set of pending/ownership histories are outside this evidence.

### Standing typed streams

A standing imported `AsyncIterable<T>` can be consumed with `await*` in a source.
This is a separate producer, not a long-running ordinary `Host` method:

```rx
export pure fn feed(key:string): AsyncIterable<{seq:number;text:string}>
```

Inspect the exact generated item and sink names using the normal build command
with `--print`. The matching adapter has one method-specific producer:

```blood
// Required even if the app has no native launch configuration.
pub struct HostLaunch {}
pub fn capture_launch()->HostLaunch {HostLaunch {}}

pub fn produce_feed(launch:HostLaunch,key:str,mut out:FeedStreamSink,cancel:std.tasks.CancelSource)
    -> Result<(),str> needs {clots.WindowWakeHost} {
    if !cancel.is_cancelled() {
        if !out.send(FeedStreamItem {seq:1.0,text:key.clone()}) { return .Ok(()) }
    }
    .Ok(())
}
```

Use the generated types rather than redeclaring them. Return `.Ok(())` for clean
end, or `.Err(message)` for failure. Observe cancellation in external blocking
operations and stop when `out.send` returns false. The generated worker owns
sequence numbers, terminal delivery, queues and window wake; the adapter cannot
access UI state. A stream-only app has an automatically generated empty `Host`
and should not declare another one. Ordinary `Promise<T>` method signatures are unchanged.

For every stream app, author a sendable `HostLaunch` type and `capture_launch()`.
The generated entry calls `capture_launch` once before starting any worker. It may
request `std.sys.Env` there, but `Env` itself is not passed to workers. The entry
copies the typed context into each independent stream slot and the serial host
worker. `produce_*` receives the launch context as its first parameter, separate
from its RX arguments and generated stream jobs. If the app also has ordinary
host methods and requires launch data, its constructor is
`pub fn Host.open(home: Option<str>, launch: HostLaunch) -> Host`; it runs in the
ordinary worker and can retain the launch context in Host. Otherwise `Host {}`
is sufficient. Non-stream hosts keep the ordinary one-argument constructor.
Use plain owned, immutable launch data; do not put secrets in RX arguments,
records, returned events, logs or persistence. This is not an environment
service, credential store or an implicit authorization mechanism.

The first item settles the standing wait; later accepted items are new turns.
An empty clean end is an error; after data, clean end retains the last value.
Refreshing/changing a question or retiring its owner invalidates that producer
generation before requesting cancellation. Old queued values cannot change the
current owner. Four bounded independent producer slots are available; each
generation has a two-record queue, with backpressure outside the UI thread.
Capacity exhaustion is an explicit typed failure. An open stream does not
occupy the ordinary serial method worker. Closing a stream app closes every
input, cancels active producers and shares the same total five-second shutdown
deadline across stream and ordinary workers. In headless `check settle`, an open
stream that has already delivered its first item is not a pending forever wait.

Build a non-network stream app with the existing command:

```sh
node scripts/build-app.mjs tests/native-stream-worker/app.rx OUT
```

Network capability is opt-in, not implicit in `await*`. The app declares
`{"network":true}` in `host-capabilities.json` next to its entry and the caller
must explicitly pass `--network`. An absent flag refuses before build;
unknown capability keys, unexpected flags and network flags on ordinary apps
also refuse. This grants the pinned network providers/dependency to that
stream app only; it does not supply credentials, choose an endpoint or
authorize any outside operation. In a network adapter, shareable Net, Poll,
Clock and HostLookup are wired at entry; the producer owns connection and
cancellation logic. For example:

```sh
node scripts/build-app.mjs examples/opencode/app.rx --print --network
node scripts/build-app.mjs examples/opencode/app.rx OUT --network
OUT/app
```

Only checked standing imports returning typed `AsyncIterable<T>` are admitted.
Imperative `await*`, arbitrary iterators or dynamic producer calls remain named
refusals. Streaming does not imply automatic retry, replay or caching. A native
adapter has to specify those policies and report transport failures itself.

### Host turns and action settlement

These are the native question and action contracts; neither host method names nor row shapes affect scheduling.

- **Launch:** A standing `await` publishes its loading frame before an immediate reply can supply the value.
- **Refresh:** A refresh starts a new request and supersedes only the preceding answer to that same question, not any action awaiting the same method.
- **Retry:** A failed question displays the nearest error fallback, and a retry leaves that fallback mounted until a successful answer replaces it.
- **Ownership:** The host receives copied typed arguments and a request ID; the app thread consumes its success or error as another turn, never by re-entering the launching handler.
- **Execution:** One background thread owns the single mutable `Host` and calls its plain `Result` methods in launch order, one at a time, returning replies by wake without running host code on the UI thread; the engine still accepts independent replies in any order.
- **Closing:** Once the window closes no more handlers run, and the process gives the worker five seconds total to finish running and queued calls before exiting even if a method never returns.
- **Suspension:** Each action runs to its next `await` and saves its own continuation, lexical bindings and catch destination.
- **Delivery:** Resume by request ID exactly once in reply order, even when two invocations share arguments or the originating control no longer exists.
- **Truth:** An ordinary write in a suspended change is held until settlement, and rejection does not undo ordinary writes made before the throw.
- **Visibility:** An optimistic write publishes immediately on the displayed layer, and a functional guess applies to the preceding displayed guess rather than to held truth.
- **Joining:** Changes which share a pending write or meet through dependent computation settle together, while an unrelated write can still publish.
- **Rebasing:** On resumption a functional truth setter uses the current truth draft, including earlier resumed setters, so a map over a deleted item cannot restore it.
- **Failure:** A rejected call or failed imperative snapshot enters the matching ordinary RX catch at its await or read, then continues after that block, rather than dropping the action or replacing its earlier writes.
- **Settlement:** When the last wait of the joined change ends, discard its guesses and reveal truth, including catch writes, in one retained frame.

## Checks

Run `sh scripts/check-native.sh` with the pinned compiler and frontend. It runs strict
source type checking, native admission, retained native contracts, Todo, Tracker,
the direct UI and controls tests, typed mailbox, Notes storage checks and
actual native Notes workflow with isolated persisted data. The public Notes
build and no-window startup are checked separately; no OS window is measured.
No browser or web compiler execution is part of this check.
Menus, arbitrary stack/overlay placement and general authored focus/shortcut APIs still need
typed native contracts.
