# Element and handler boundaries

Review this list when adding an element, binding or fast path in `generator/engine`
or `ui/`. A skipped evaluation, binding, output or route needs a reason. Changes
to visible behavior need an original Chromium recording and native replay in the
[gate](README.md), or a named refusal. A documented native difference is not a
Solid match. This is a code audit, not a claim of parity for all browser behavior.

## Generator

| Boundary | Reason and check |
|---|---|
| `regions.mjs`: event sites | Form `onSubmit`, button `onClick`, text `onInput`, checkbox `onChange`. Other event attributes are refused, not bubbled. No handler means no app callback, not a disabled control. Fields and checkboxes still get local edit routes; implicit submission can still reach the form. No browser navigation. See `forms`. |
| `regions.mjs`, `generate.mjs`: button type | Missing type defaults to submission in a form. Constants and checked alternatives use the current type, including changes during a click. Unsupported reset and unproven domains are refused. `forms`: `button-types`, `absent-button-type`, `unadmitted-button-type`, `reset-*`. |
| Disabled fieldsets | Only the first reached direct legend escapes its fieldset gate. Fragments, components, slots, branches and rows are transparent here; an intervening element is not. `forms`: `legends`, `legend-sources`. |
| Textarea and input defaults | Plain textarea children and interpolation supply the pristine default; explicit value wins. Markup/control flow as child and dynamic placeholders are refused. Checkbox state uses `checked`, not text. Unsupported input types are refused. Missing bound text means an empty field, not the word `undefined`. `forms`: `textarea-children`, `ownership`, `optional-value`, `unadmitted-null-value`; `admission`. |
| `dom-props.mjs`: value and checked | Follow the pinned compiler's DOM effect groups, not screen ancestry. Literal defaults, refs, events and native style aren't dynamic DOM assignments. Unplaceable fields are refused. The old `onInput` exclusion was wrong: earlier checks used handlerless text and rejected checkboxes, never a rejected text edit with a handler. `forms`: `templates`, `controlled-drafts`, `controlled-same-turn`, `held-typing`, `per-instance` and its cross-instance mutation. A held proposal alone is not a published assignment; a group reading ahead can reassign its plain fields from publication. |
| `regions.mjs`: text and layout | Flatten bare inline prose only; styled and structural boxes retain layout. Composite buttons use a pressable container without duplicating its name text. Unsupported component/control-flow button labels and interactive descendants are refused. Empty arms without declarations have no lifetime. Fill heights pass through conditional wrappers, not through the root or list rows. Native styles use safe defaults for missing, negative or nonfinite measurements where invalid. See `frame0`–`frame6`. |
| `names.blood`, `output_ax.blood`: names and visibility | Ignore blank explicit names, resolve the first matching linked/wrapped control and exclude hidden descendants from name collection. `aria-hidden` removes a subtree from accessibility, not painting or input. A focused descendant can cause Chromium to expose a mounted ancestor again. See `chromium`, `label-cases`, `label-remount`. |
| `generate.mjs`, `effects.blood`: refs, effects and disposal | Only controls have Bind holes; other ref sites are refused. Refs run once per lifetime and settle before effects. Disposed owners cannot queue callbacks. Pending inputs withhold apply; an independent full walk checks changed owner/site pairs. Keyed loading can park the same child outside the visible tree; this is not removal. `held`: `rearm`, `outside`; `chromium`: effects. |
| `ax-roles.mjs`: role and states | Statically known roles use the native vocabulary; true dynamic roles and unimplemented ARIA relationships are refused by name. `none`/`presentation` remove a role, not a subtree. Alert/status, landmarks and button pressed state use [accepted mappings](../../../docs/engine.md#accepted-accessibility-differences), not parity claims. `chromium`, `admission`. |
| Non-native metadata | `class` and `data-*` do not apply CSS or create native semantics. See [engine rules](../../../docs/engine.md). |

## UI library

- `projection.blood`, `projection_input.blood`: scrolling containers aren't
  controls. Forms and labels route separately. Label clicks forward to the
  linked control when press and release agree. Enter uses the first submitter,
  including a blocking disabled one, ignores nested forms and counts only
  single-line fields as blockers. Textarea Enter edits; checkbox Space toggles.
  Modifier shortcuts aren't ordinary activation. `forms` also checks cancellation
  and a click that removes or disables the submitter. The library defaults to
  one Submit for a bound form. Generated apps opt into click-first routing so
  they can settle effects and check cancellation and the live submitter first.
  `ui` checks the library path; `forms` checks the generated path.
- `projection_window.blood`, `loop.blood`: reject stale, disabled, parked and
  unreachable targets. Selection is for text fields only, repeated selects
  coalesce and blur requires current focus. The `app check` command's press/focus
  filters are not the event path.
- `output_editor.blood`: changed text sends Field. A matching live owner and
  multiline mode are required to restore an editor; only multiline fields scroll.
  Stale revisions can't overwrite unseen edits. An echo preserves selection;
  a deliberate same-turn rewrite can replace a rejected draft. Native preedit
  rebasing is an [accepted difference](../preedit/README.md), not a match.
- `records.blood`, `records_validate.blood`, `output_ax.blood`: explicit roles
  precede inferred ones. Native checkboxes use Switch. Decorative and hidden
  nodes are omitted. Editable AX values use the cached editor draft. Structural
  and state commands take the full validation path, never the text-only path.
- `layout*.blood`, `output_paint.blood`: leaf Text, Button, Spacer, Icon and
  Surface don't lay out descendants. Editor text has its own sizing, wrapping,
  placeholder, clipping and scroll rules. Checkboxes draw an indicator rather
  than a text label. Containers aren't leaf glyphs; empty/offscreen lines aren't
  painted. Optional windowed-library lists don't prune RX row traversal.
