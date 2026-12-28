# Pinned frontend refusal audit

Run the same frontend entry point the build uses, without requiring a style
sheet or invoking Blood:

```sh
node --conditions=browser --input-type=module -e \
  'import {plan} from "./scripts/blood.mjs"; await plan("examples/notes/app.rx")'
```

The pinned RX checker accepts all five modules. The plan call reports
`PlanSourceError: plan v2 supports one RX module plus host imports` at
`examples/notes/app.rx:2:1`, from `frontend/plan/resolve-v2.ts:270`.
`scripts/blood.mjs:20` enables `compose`, not `async`. No plan or Blood
output is produced for Notes. The stock `build-app --print` stops even
earlier at the missing sibling `.json` sheet; that is not an RX diagnostic.

## What else must change

The first refusal masks these independent gates. **Probe** means the stated
result was reproduced with a small, separate input; other gates were traced in
the frontend or generator source. The main RX checker accepts each feature
as used in the app after the single `optimistic` → `guess` change.
That is not a claim that main can generate Blood.

| Notes location and small RX example | Pinned plan or generator result |
| --- | --- |
| `app.rx:2–5,84–88`: `import { Editor } from "./editor.rx"; <Editor note={note} onSave={save} />` | **Plan refusal.** `frontend/plan/resolve-v2.ts:268–270` requires one RX module. Even after that check, `:863–864` only looks for components in its own module. The composed plan can carry value props, actions as props, and prop calls (`:549–554,866–883`), but `frontend/plan/resolve-v2.ts:122–128` carries prop kinds instead of their types. |
| `app.rx:8,14–16`: `source drafts: Draft[] := []` with `Draft` imported | **Plan refusal beyond the module gate.** `frontend/plan/resolve-v2.ts:176–194,731` only looks for type declarations in the current program/component. It does not resolve imported record aliases. |
| `api.d.rx:1–2`, consumed at `app.rx:1,13,65`: `export pure fn load(): Promise<Row[]>` and `export fn save(id: number): Promise<number>` | **Plan refusal (probe).** `frontend/plan/resolve-v2.ts:327–335` requires scalar return text by default, or direct scalar/record/array type text with `async`. The probes with the actual declarations rejected the `Promise<...>` forms even with async enabled. Default options also reject pure hosts. |
| `app.rx:13,16,23`: `source notes: Note[] = await loadNotes()`; `source guesses: Draft[] = []`; `refresh notes` | **Plan refusal.** Type annotation on a question source is rejected by `frontend/plan/resolve-v2.ts:715–722`. An untyped await source is not an async memo; `:752–756` only admits an awaited equation. `:567–578` only allows `refresh` with async enabled and targeting a memo, not the writable question source used here. |
| `app.rx:76–90`: `{errored fallback(e) { <p>Failed</p> } { {loading fallback { <p>Loading</p> } { <Editor /> }} }}` | **Plan refusal with the actual options.** `frontend/plan/resolve-v2.ts:930–941` needs the async tier. That tier represents the simple boundaries, but not the error binding (unused in this app). `generator/plan-ops.mjs:66–68` rejects async memos; `generator/plain-markup.mjs:37` only admits ordinary element markup in that position. |
| `sidebar.rx:20`, `note-list.rx:16–18`, `app.rx:18–21,44,48,54–56,66–71`: `items.filter(x => x.id == id)`, `items.map(f)`, `items.find(f)`, `items.some(f)` | **Plan refusal (probes).** `frontend/plan/resolve-v2.ts:488–490`: `unsupported call filter`, `map`, `find`, or `some` in method form. Global `filter`/`map` helpers are recognized. The plan also has no optional/undefined record type for a missing `find` result (`frontend/plan/types.ts:10–15`); the app uses explicit truthiness guards, not `?.`. |
| `note-list.rx:3–4,17`: `fn preview(row, guess) => guess ? { ...row, title: guess.title } : row` | **Plan refusal.** A top-level helper is an extra declaration (`frontend/plan/resolve-v2.ts:277–279`); a call to it is not a plan expression (`:488–490`). The record spread is also refused at `:424–425`. This spread also occurs in the pin/save copies (`app.rx:44,66`); the narrow list-edit recognizer only accepts a particular global `map` write (`:625–654`), not these functional method calls. |
| `app.rx:44,54,66–71`: `notes := rows => rows.filter(n => n.id != id)` | **Plan refusal.** Normal functional setters are recognized as statement-bodied drafts only, not a replacement value callback; see `frontend/plan/resolve-v2.ts:591–605` and `frontend/plan/list-ops.ts:56–57` (`functional plain writes are outside plan v2`). The optimistic step separately supports a functional updater (`resolve-v2.ts:585–589`). |
| `note-list.rx:19`: `rows key id = matches.toSorted((a, b) => b.updated - a.updated)` | **Plan refusal.** A keyed memo only admits the global `map` into an explicit keyed record (`frontend/plan/resolve-v2.ts:737–751`). An unkeyed `toSorted` expression is accepted (`:475–485`) but the ordinary generator refused the isolated sort probe at `generator/plain-expr.mjs:102`. `For` itself only records `key: "identity"` (`resolve-v2.ts:924–929`); the projection's declared key must survive separately. |
| `sidebar.rx:15–22`, `note-list.rx:28–39`: `{for f in folders { <button>{f.name}</button> }}` and `{for n in notes { <li>{n.title}</li> }}` | **Generator refusal (probe).** A simple plan with two live Fors can resolve, then `generator/plain-list.mjs:35–36` refuses it. Its ordinary component/list path has an additional component expansion guard at `:43–46`; it currently needs a `list.key` in the JSON sheet at `:67–70`. |
| `note-list.rx:25–29`: `{if rows.length == 0 { <p>Empty</p> }} <ul>{for n in rows { <li>{n.title}</li> }}</ul>` | **Generator refusal (probe).** Simple plan `show` beside a list is representable (`frontend/plan/resolve-v2.ts:917–923`); ordinary list markup rejected `show` at `generator/plain-markup.mjs:37`. |
| `sidebar.rx:24–30`, `editor.rx:21–24`: `<form onSubmit={e => { e.preventDefault(); if (empty) return; add() }}>` | **Generator refusal (probe).** The plan has event `preventDefault`, `if` and bare `return` (`frontend/plan/resolve-v2.ts:533–547`). The scalar handler takes only one `onClick` and only writes or one action call without arguments (`generator/core/lower.mjs:328–341`); forcing `preventDefault` through that handler produced `unsupported handler step preventDefault`. Ordinary-list event lowering is likewise click-only. |
| `sidebar.rx:31–32`, `note-list.rx:23–24,36–37`, `editor.rx:26–35`: `<input value={q} onInput={e => { q := e.currentTarget.value }} />`, `<textarea value={body} />`, `<input type="checkbox" checked={pin} onChange={e => { onPin(e.currentTarget.checked) }} />` | **Generator refusal (probe).** Under `compose`, v2.3 can carry the attributes and property reads (`frontend/plan/resolve-v2.ts:905–916`). The scalar generator refuses plan version 2.3 (`generator/scalar.mjs:127`). The frontend's separate plan type environment only gives events `target.value`/`currentTarget.value`, not `checked` (`frontend/plan/types.ts:19–20`); it is not used to refuse ordinary plans. Native control values, multiline text and focus must be implemented rather than inferred from admission. |
| `sidebar.rx:16–17`, `note-list.rx:30–31`, `editor.rx:34–40`: `<button class={selected ? "row selected" : "row"} aria-pressed={selected ? "true" : "false"} disabled={!dirty}>` | **Generator refusal (probe).** Plan attribute shape as above, same v2.3 scalar refusal. CSS classes, geometry and theme are not converted: `scripts/build-app.mjs:7–8,22` expects a clots JSON sheet, not `style.css`. The layout rules, OS dark preference, rollover and scrolling are not in the plan. |
| `app.rx:31–35,53–57`: `action add() { selected := 0; pickFolder(1) }` | **Plan refusal.** Nested action calls are refused at `frontend/plan/resolve-v2.ts:561–565`. |
| `app.rx:62–71`: `action save() { optimistic preview := draft; try { let stamp = await write() } catch (e) { failed := true } }` | **Not a general native action.** The plan can express the individual `optimistic`, `await` and untyped `try` steps (`frontend/plan/resolve-v2.ts:507–589`); admission of this full action is blocked by the host, question and write shapes above. `generator/core/lower.mjs:256–321` only supports narrow async action patterns rather than this optimistic preview, replacement and cleanup. |

The checkpoints for exact held writes, focus and keyed identity are in
[`recording.txt`](recording.txt). The isolated probes do not establish any
native behavior for Notes. The current-RX diagnostics and browser comparison
are in [`RX-VERSIONS.md`](RX-VERSIONS.md).
