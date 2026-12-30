# Native dialog verification-first stage
Exact public bdfbdf9677684c5cf5ec875801fd3e218510368b / tree abd107bcbfb3ec952fe5c72ccf6a591ef2f9a11a. Historical initial review read only; this test-only stage is based on that exact tree. No product, native or browser runs. Actual checked in-memory readPlan+generate witnessed dialog and stack named unsupported native element, overlay named unknown-style-field, ordinary inline box control generated110482 chars.

## Contract and product seams (not implementation)
Minimum proposal explicit native root <stack style={{w:"fill",h:"fill"}}> main box + conditional <dialog label="Confirm" onDismiss={()=>{...}}> ordinary centered child content </dialog> </stack>. One attached dialog at a time, only at this root layer (refuse nested/parallel dialog, not generic portal). Exact final spelling negotiable with actual implementer; no web modal semantics. Root stack avoids silently changing ordinary sibling layout; existing conditional Region root Col wrapper must propagate fill for full-viewport barrier. Background stays rendered and retained, but no interactive authority while dialog attached. Dialog role, visible controls and explicit cancel/confirm actions; Escape invokes only exact active dialog callback when not consumed by active IME (test focused button first); optional separate IME control later. On opening focus first eligible dialog control in tree order, Tab/Shift-Tab wrap only inside, no eligible -> none. Close restores prior exact live eligible focus if same generation/binding, otherwise none, never same-key retarget. Initial simple fixture uses Cancel then Confirm then drop leaf (nonfocusable). No implicit outside click dismissal or general pointer/shortcut API.
Existing Spec/Node tier/blocks_input + geometry in projection.blood:465–486 and projection_window:715–778 establishes visible geometric blocker; ref_blur_tests.blood covers hidden/covered focused field and rejected refocus. It does NOT establish functional modal authority: App.dispatch constructs revision-only Projection and admits() checks Records liveness/disabled, not modal geometry. Root shortcut currently scans root binding; make active dialog exact own binding the only Escape route, suppress other background shortcuts. Records needs one attached modal scope, derived from accepted record tree and generation, not z or alpha. Validate at atomic record preflight (do not partially mutate on >1 scope). project_binding_live/admission and direct activate/focus/field/drop source+target/scroll all scope-aware; preserve genuine retirement/rebind facts and background focus restoration separately. Existing project_tab_plan and both fast and full logical tab walk rely on liveness+geometry; scope there or centralized pick predicate. Existing AX compute_area drops covered boxes geometrically; ensure background controls absent/non-actionable including offscreen. Drag opened over background cancels even if retained source remains live; ordinary grip also canceled permanently, no activation after modal close. Native window pointer/paint/real platform a11y unmeasured.

## Planned independent controls
This future proof is source draft, no build claim. Strengthen at staging with exact physical backdrop hit Down/Up known outside panel, AX packet background absence or nonactionable policy, root shortcut negative if exposed, removal of opener while modal held (separate arm: independent native reply or modal handler conditionally removes opener then closes; focus should none), ordinary grip capture before modal open and close then stale Up. Keep those separate from test's primary path. Add actual scope-guard mutation (omit modal constraint from current record binding liveness) expected to expose background direct Activate authority with no unrelated crash. Build runner can reuse existing tests/native-drag-contract/check.mjs shape (workspace(out), packageFile('clots_app'), generated.blood, proof.blood as main.blood, build, timeout30s, clean). Raw authority-gap builds as hostless standalone package (packageFile('modal_checks'), main.blood only); no product modifications. Existing source exact named refusal already observed; raw and authored native arms unmeasured. No physical OS claim.

## Materialized independent tests

Actual source-only baseline command (Node 24 with pinned RX condition)
`node --conditions=browser tests/native-dialog-contract/check.mjs --source-only`
passes named unsupported dialog and stack element probes, named overlay
style refusal, ordinary inline control (110482 generated characters),
and both actual authored fixture refusal checks. This is not modal
support. The standalone raw authority-gap characterization and future
authored native runner have not built/run.

- `authority-gap`: existing raw native geometric-only Stack/Spec fixture.
  Require an actual valid covered Background and blocked physical pick
  before inspecting current Records direct Activate authority. This
  characterization never declares an explicit modal authority.
- `primary`: original independent composed modal test (retained background
  scroll, exact prior real background drag and focus both witnessed,
  scope direct and AX authority, wheel isolation, actual Tab and Shift-Tab
  wrap, Escape once and exact opener restoration, retired modal action
  refusal and actual subsequent confirm/background activation).
- `backdrop`: a fresh fixture has witnessed positive background AX
  membership; modal opens and retains background Records but active
  AX packet has modal/cancel/confirm, not background group, controls,
  drag or scroll. Actual projected modal and inner labelled panel
  geometry independently locate a point outside panel, inside backdrop;
  real Down/Up at it gives no action or close. After close the retained
  background AX membership and positive action return.
- `grip`: a separate real ordinary Down captures the background
  control; independent AX focus does not already clear it. Enter opens
  modal and retires grip, Escape closes, old physical Up cannot activate
  background. A fresh actual click still works.
- `retire` and `retire-recreate`: separate authored fixture and fresh
  contexts remove the exactly focused opener while modal remains,
  optionally recreate its same-label/key lifetime, close through a real
  modal action, then require no restoration to replacement or unrelated
  peer. Positive native focus/Enter on surviving peer follows. No
  injected focus API, implicit dismissal, OS dialog or pixel claim.

Future runner commands (all actual native execution pending):
```sh
node --conditions=browser tests/native-dialog-contract/check.mjs authority-gap
node --conditions=browser tests/native-dialog-contract/check.mjs all
```
The five authored arms use two builds (ordinary composition and separate
retirement fixture). Compile, unsupported source, process timeout or
arbitrary trap is not a semantic pass. Scope-guard mutation is planned
only against an actual product seam after baseline support exists;
no fabricated prospective mutation is executed.

Source inspection of pinned public APIs confirmed Projection.activate,
admits, pick_layout, resolve_geometry, Loop.event, AxPacket/pack_full,
Interaction.grip/drag and native button focus routes exist. Existing
project_focus changes only focus/path and does not itself cancel a live
ordinary grip or drag; the extra pre-open assertions distinguish
actual modal scope cancellation from earlier focus. Test harness still
requires real native compile and exact outcome verification.
