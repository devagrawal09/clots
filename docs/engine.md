# One RX generator

Proposal, not the CLI. `generator/engine/` and `tests/engine/` run on Blood 0.0.25.
After the README setup: `npm ci --prefix tests/engine && node --conditions=browser tests/engine/check.mjs`.
Compare Solid 2.0.6 text with hostless `Loop.turn` Records in tree order after mount and every click.
The spike exercises two panels, two lists, state in each row, branch disposal/re-entry, props and batched writes.
It only mounts immutable string lists; it does **not** prove list edits, form controls, async or visual parity.

## One path

Generate by operation and by element, never by app, counts, field names or combinations of features.
Every rule must fit one sentence about RX or the screen. No optimizations before both target apps run.
Later, missing information widens the checks in the same code; it never selects another generator.
At **every** step compare with Solid after each event and reply. Repeat with fields renamed, markup reordered,
a part extracted into a component, and a list or handler added. Check identity and edits as well as text.
Have an independent reviewer check for shape tests. A different author runs unseen apps and reports only
which general rule failed. No proof against old generated code and no fixture names in the engine.

## Reader decision and contract

**Keep the RX pin for the first step; replace the untyped plan builder with a typed adapter.** The pin
`fdbcad921c6bc1cae59cbebe9905eeabc480e88f` already checks the modules in `examples/notes`.
Moving to `974c0c73e1489c2a4f1d827d8fa5477adb73f43a` alone gains no plan; it changes `optimistic` to `guess`.
Both expose internal `ref/src/modules.ts:loadModules(entry, read)`, `src/check.ts:checkModules(set)`
(diagnostics, signatures, CP-6 models), `types/project.ts:projectModules(set)` and `PRELUDE` under `ref/`.
Use the checked RX AST for bodies and CP-6 for identities, read modes, calls and writes. Run TypeScript's
`createProgram` on the projections with strict null checks and Solid JSX types; query `getTypeChecker()`
for declarations and call signatures. The public compiler `app` builds JS, not a typed AST.
Projection lines aren't node IDs. Match declarations by module and lexical symbol; pass declared types
through the RX expression walk, including callback arguments. Never zip expressions by line or parse JS.
Pin RX in `frontend/pins.json` and TypeScript/Solid by lockfile. On upgrades check AST tags, lexical IDs,
projection bindings and diagnostics against saved small plans and run the frame tests before changing the pin.

- Extend v2: keep `plan/resolve-v2.ts` (1,100 lines), `types.ts` (365), `list-ops.ts` (410), diagnostics
  (204) and the RX bridge; delete no files. Estimate +500–900 lines and continued duplicate type rules.
- Adapter: keep the bridge `frontend/tsx/rx/`, diagnostics and draft lowering. Replace `resolve-v2.ts` and
  `types.ts` with ~900–1,400 lines for schema, symbol/type import and lowering; retain useful type helpers.
  Keep existing TSX/eval callers on v2 until migrated or explicitly retired. Don't delete a supported input by accident.

Version the typed plan. Give each binding a module-local ID qualified by module, each expression a result type,
and every refusal a code and RX location. Intern structural types: safe integer, bool, string, record, array,
optional and callable signature. Reject `unknown-type` when `any` leaves the native layout undecidable.
The following are reader changes, **not** new app shapes. First means needed to read the unchanged app in step 1.

| RX surface / gap in v2 | What crosses the boundary and how it lowers | First |
|---|---|---|
| Several files, imports, shared aliases | One entry plus reachable definitions by ID; resolve aliases and record fields once, not by spelling | yes |
| Props, forwarded callbacks, action calling action | Parameter/result types and resolved `call` target; distinguish callback, action launch and awaited host | yes |
| Pure local `fn` | Typed body and pure call by ID; emit a Blood function, evaluate arguments once | yes |
| `source x := ...` vs `source x = ...`, typed `[]` | Initial value vs standing question, type including item, optional key and optimistic capability; override a question until it re-derives | yes |
| `= await f(...)`, writable or keyed, `refresh` of a source | Question holds host ID/args, resolved `Promise<T>` payload T and purity; refresh drops override, re-asks; preserve key if declared | yes |
| Direct and functional assignments | `write` with value or typed updater lambda over previous draft; do not rewrite to a snapshot read | yes |
| Record spread and update | Ordered `object` entries (field or spread); copy field values left to right, last wins, fresh record identity | yes |
| Method `filter`, `map`, `toSorted` | Normalize receiver to array operand; typed lambdas, two item parameters for comparator | yes |
| `find`, `some`, array `includes` | One short-circuit `search(array, predicate, result: item/index/exists)`; item is optional, membership uses value/identity equality, not substring | find/some |
| Keyed sort or selection | `project(key, expression)` accepts any typed record sequence with scalar key; reconcile after evaluation | yes |
| Optional values and guards | Carry `optional(T)`, presence tests, guarded access and lazy default; preserve control flow, don't erase absence | guards first |
| Attributes, form and event types | Keep ordered attrs and handler scopes, target/currentTarget typed by control (`value: string`, `checked: bool`); preserve button type | yes |
| Async steps and boundaries | Keep `loading`, `errored`, `await`, `try`, `optimistic`, `refresh`, `affects`, probes even when props are present; no CLI mode split | read all |

```text
component Name(props: { rows: Row[] }) { hit = props.rows.find(r => r.active); <span>{hit ? hit.title : "–"}</span> }
plan: hit: optional(Row) = search(prop(rows): Row[], r => get(r, active): bool, item)
      text(cond(present(hit), get(unwrap(hit), title), "–")): string
Blood: let hit: Option<RowRef> = first_active(rows)
       let label = if hit is .Some(r) { read_title(r) } else { "–" }
```

`if` and `?:` narrow the tested value on the taken edge (presence plus RX truthiness for optional scalars).
`?.` maps only Some; `??` evaluates its right side only for None. Recheck after suspension or a new read;
never turn None into an empty record. Missing, not-yet-loaded and failed are three different states.

## Regions and one update

Expand each component site in its enclosing region. Give its declarations fresh IDs. Value props are getter
expressions in the caller's scope, not copied seeds. Callbacks carry that scope even when forwarded.
A component is **not** a layout box. Root, each branch and each row get a fixed template and typed state:

```blood
struct Region2 {
    id: clots.Inst = clots.Inst {}, picked: bool = false
    last1: str = "", rows: Vec<Region3> = []
}
```

`App` owns root, slot generations/free list, revision, store arenas and open changes. Use typed handles for
shared records, never borrowed pointers into a growing vector. Keep a list's order separate from row identity.
A row owns its local sources, memo results, active branches and last sent holes. Reuse slots only after
detachment, bump generation and invalidate stale events. Release descendants and outstanding reader interests.

1. Check displayed revision, live handle, generation, binding, action and disabled state. Resolve the owner
   via instance ranges; `Records.rank` gives the current position, never the key. Copy event payload first.
2. Run straight-line Blood for the handler. Ordinary reads see the settled snapshot, not earlier assignments.
   Setter reads of the target see the draft (`inSetter`); functional updates compose. Keep last write per cell.
   Calls and bubbling share the event. A local return exits its body, not the commit. No tape between writes.
3. Mark actual changed locations from the executed writes. Statically collect possible reads through props,
   functions, both arms and store paths. Route a known field change by record identity to each occurrence;
   an unknown index widens to its collection, not the whole screen. A row-local signal starts at that row.
4. Recompute affected memos in dependency order, then guards and list membership before descendant holes.
   Skip retired work. Compare scalar values and reference identities, not record contents. Preserve lazy branches.
   A global predicate or comparator can require a whole sequence; one local change need not walk sibling rows.
5. Match within each list by RX identity: record handle, scalar value plus occurrence, or a projection's
   declared key. Never infer an `id` field. Preserve duplicate occurrences in Solid order; moves retain state,
   removal and re-entry do not. Mount new instances detached, then use `order.blood:reconcile` per Rows hole.
6. Diff each result against the last **sent** one. One begin/commit per publication, at most one turn per
   synchronous event. Publish caches with the frame; discard invalid work, rebuild from model on Rebuild,
   retry delivery without replaying a handler. No full-screen clone or runtime subscriber graph.

## Async work and the host

Generate a typed request/reply pair per import from its signature, not commands that know about a list.
For `save(id: number, text: string): Promise<number>`, for example, emit `Request.Save(Call, i64, str)`
and `Reply.Save(Call, Result<i64, HostError>)`. The author implements `Host.submit(request)` and returns
replies through `App.reply`; a queue prevents re-entry. An immediate reply is legal. Check call ID, kind,
owner generation and question version. Superseded query answers cannot win; distinct action replies all count.
External edits use typed source setters, with the same draft and hold rules, never UI handles or special moves.

- Compile each `await` to an exit and a resume function. Keep only live locals, owner, catch target and
  change ID across it. A launch runs to suspension; its caller continues. The same instant's ordinary writes
  wait together. Resume in that change, in reply order; rejection enters catch there. Plain writes are intent,
  not rolled back on rejection. A group publishes when its actions and blocking readers have settled.
- Keep committed values, sparse held drafts and displayed guesses separate. Another proposal to a held cell
  joins the group; unrelated work proceeds. Derived reads of held values can join; direct foreign reads can
  use committed values. Keep actual reads for committed and held passes until commit. Static supersets decide
  *what to check*, not *what must wait*: `flag ? slow : fast` must not block on `slow` when false. Record
  branch bits and actual held IDs per pass, not reverse subscriptions. Only triggered passes can join groups.
- Functional guesses build on the displayed value including prior guesses. Overlapping guesses on one slot
  share a hold. Derive from the guess immediately; a differing answer corrects the draft while the displayed
  guess may persist. Reveal truth and remove the group's guesses together, including catch writes on failure.
- `latest(x)` reads ahead (including a displayed guess), not this handler's own writes. `pending(x)` probes
  actual reads waiting for a new answer, not any open request. Guess alone and quiet refresh don't set it;
  `affects` marks through commit. A probe doesn't hold; plain reads of the same probed slot stay on screen.
  Snapshot structured latest inside the probe. Before first value: reactive probes suspend, imperative pending is false and latest throws.
- First unresolved reads go to nearest armed loading fallback. Once content showed, keep it during refresh.
  Hidden readers don't hold. Rejection reaching a reader selects nearest error fallback with its frame;
  keep it through retry until recovery. An uncaught error stops with location. Test against Solid, not a timer.

## Lowering checklist (target, not spike coverage)

| Plan kind | Blood or edit |
|---|---|
| View `component`, `children` | Expand site; insert passed children with caller bindings at the use site |
| `element`, `text` | Template node, ordered attributes/events, typed text conversion and cached Text hole |
| `show`, `for` | Active arm via Show (zero child for empty), keyed sequence via Rows as above |
| `loading`, `errored` | Boundary state and separate content/fallback regions as above |
| View or expression `eval` | Refuse `dynamic-eval`: runtime source has no ahead-of-time template or compiled body |
| Step `let`, `if`, `return` | Scoped local, lazy branch, exit current function/continuation |
| `write`, `optimistic` | Resolve path once, stage draft or guess; accept value or updater where defined |
| `call`, `preventDefault` | Direct action or resolved prop call; set event cancellation flag |
| `await`, `try`, `refresh`, `affects` | Typed continuation, catch edge, quiet re-ask, mark until settlement |
| `listInsert`, `listRemove`, `listMove` | Splice draft by index or first key, optional append, before/after/original slot; honor distinct |
| `listReplace`, `listEdit` | Bind old row; replace or copy with changed fields; honor all matches for these and remove |
| All row steps | Guarded miss skips, unguarded uses JS −1 splice semantics; evaluate draft operands in order |
| Expression `literal`, `read`, `local`, `prop`, `get` | Typed constant, source/memo slot, lexical value, getter, field access |
| `array`, `object`, `spread` | Construct typed sequence/record in order; expand operands once |
| `length`, `index`, `slice` | Count, checked access, clamped negative-relative bounds; strings use JS UTF-16 units |
| `filter`, `map`, `findIndex`, `project`, `toSorted` | Predicate loop, transform, first index or −1, keyed projection, stable sort by comparator |
| `trim`, `toLowerCase`, `includes`, `localeCompare` | JS whitespace, Unicode case mapping, substring, host collation with matched locale/ICU; refuse `missing-collator` otherwise |
| `add`, `sub`, `mul`, `neg` | Checked safe integers (guard before overflow); string add converts operands to text |
| `eq`, `ne`, `lt`, `le`, `gt`, `ge` | Strict value/identity equality and inverse, typed ordered comparisons |
| `and`, `or`, `not`, `cond` | Short-circuit returning the chosen operand, truth negation, lazy selection |
| `pending`, `latest` | Evaluate operand under the corresponding probe, recording only reads taken |

## What the UI needs

`records_validate`, `records` and `layout_index` already support several ranges, including shared anchors
(`before_local`, then hole order), nested rows and multiple roots of a Show arm. Nested order can fall back
to ordinary layout. Windowing is separate; don't silently virtualize. Layout rejects multiple scene or row
roots. Use a document root for a forest. For true sibling row roots, group them as one logical occurrence
but insert each root as a single-root instance in the same range, moving the contiguous group together.
A branch containing **only** dynamic ranges has no node to own their ports: flatten those ports onto the
nearest static parent in source order and gate their contents, rather than invent a visible wrapper.

Map `main/aside/nav/section/div/ul/li/p/form` to containers, `h1/h2` to headings, `label/span/strong` to text.
A composite button needs a pressable container with one focus/AX target and decorative children, not a leaf.
Keep class lookup separate at template/style emission. Retain `data-*`, `id/for` for selectors and label links;
map role, aria-label/pressed, placeholder, disabled and checked to semantics, hints and state ports. Add dynamic
accessible name/hint edits where static Spec labels don't suffice. Refuse `dom-only` refs/drag payloads: no native object.
`input` and `textarea` use Field revisions; editor owns selection, undo, IME and typed bytes until the controlled
attribute effect runs again (group dynamic attributes as Solid does). Add multiline mode, line layout, navigation,
selection paint and AX ranges to the editor. Checkbox activation supplies new checked; submit button or single-line
Enter dispatches submit unless canceled, textarea Enter inserts a newline. Route input/change with target/currentTarget.

## Steps and ownership

1. In parallel: reader owns `frontend/` and plan schema; engine owns `generator/engine/` and `tests/engine/`;
   UI owns `ui/` and control checks. First read all rows marked above. Run unchanged notes with a normal host
   that replies immediately with fixed data through `App.reply` (no test branch); compare selections, pin, order,
   removal and counts. Drive only synchronous interactions; defer delayed replies, errors, saves, editing and collation.
2. Controls: UI owns editor/input/output; engine owns control lowering and events. Compare search, add, submit,
   title/body edits, checkbox, focus through moves, selection and IME. Async work can start alongside this.
3. Async: engine owns continuations/holds, app author owns host implementations. Compare first load, failure,
   retry, overlapping saves, reverse replies, switching folders and preserved drafts; add probe/hold cases.
4. Tracker: example owner rewrites host against typed API; engine fills only general gaps. Check tracker and
   notes through the same entry, including search/reorder during pending writes and stock output checks.
5. Integration owns `scripts/`, docs and deletion. Move shared quoting/block helpers; keep schema validation,
   identifiers and `order.blood`. Replace `generator/generate.mjs` with one entry; delete `scalar*`, `plain-*`,
   `core/` and remaining old emitters/proofs, `composed-list` sheet and `.Front/.Swap/.Membership` protocol.
   Migrate explicit window policies and existing checks before deletion; rerun all examples and unseen variants.
