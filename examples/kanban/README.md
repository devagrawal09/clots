# Native Kanban board

A two-column example, with real native controls rather than an app-level
pointer or drag event. The selected item's title lives in root domain
state. Each card owns its own Details visibility. Button move/reorder
actions alter only card lane/rank and preserve its logical ID.

Build after the pinned toolchain setup:

```sh
node scripts/build-app.mjs examples/kanban/app.rx OUT
OUT/app
node --conditions=browser examples/kanban/check.mjs --source-only
node --conditions=browser examples/kanban/check.mjs
```

The independent `check.blood` oracle drives actual generated App,
Loop, Records and native input; expected order is read from attached
column/row labels and exact handles, not calculated by the app's rule:

1. Todo [Plan, Build], Doing [Review], selected title Plan, three unique
   card labels and full native row handles/owner IDs.
2. Expand Plan, then real native Tab through controls to Earlier Build
   and Enter. Expect [Build, Plan]; both row handles/owners and Plan's
   local expansion survive within the keyed parent.
3. Edit the selected root title to Plan corrected with native field
   input; placement, row/button identity and local expansion stay.
4. Move Plan to Doing by native pointer down/up using actual clipped
   button geometry. Now Todo [Build], Doing [Plan corrected, Review].
   Root selected title stays; moved row starts a new owner and Details
   is collapsed. Build and Review owners stay. A previously captured
   actual old-row activation must not route after its owner retires.
5. Move back. A fresh Todo owner represents the same logical card;
   title survives and local Details stays collapsed. Full generation-bearing
   instance/handle identity differs from both retired lifetimes; its numeric
   owner slot may be reused. Both captured original and moved activations
   must be rejected after return. Boundary reorder buttons are deliberate
   no-op actions, not negative-index wrap.
6. Down on Build's move button, Move and Up over Plan's move button:
   no routed activation and unchanged board. A subsequent valid click
   still routes one move; this is not a drag capability.

The fixture is hostless. Source admission explicitly refuses authored
pointer, drag, drop, shortcut, canvas and positional style inputs by
name; ordinary native button activation is admitted. There is no
author-level drag feature, fake browser event or DOM API here.
Actual native release and isolated public build + `check --help` passed.
The first compiled proof on the previous generator failed after correct
same-parent order: both card instances changed and local expansion was
lost (actual Plan handle 9:1/owner1 to 41:1/owner7, Build 16:1/owner2 to
34:1/owner6, Details 1 to 0). The general keyed-row correction, not an
app-specific workaround, preserved both handles/owners and expanded state.
A later assertion was wrong about the recyclable numeric owner slot:
actual original Handle 9:1/Inst 2:1/owner1, moved 31:2/7:1/owner6,
returned 8:2/2:2/owner1 with Details 0. The test now requires the full
instance generation and Handle to differ and both older actual captured
activations to refuse, rather than demanding a never-reused slot index.
The actual clipped-geometry cross-target pointer negative and following
valid click then also passed. No authored drag feature, OS window,
platform presentation or paint was measured.

Raw SHA-256 receipts: compile-only harness ownership refusal
`927e5723e05474d0047cf7478610dbe8550429e15e310205b8cf18d826ea5d8d`;
pre-fix actual lost row state diagnostic
`9a093d3fb3a6dc2a648751b9e7b218692eb3070229728afd466c27e28c07b89c`;
numeric owner reuse diagnostic
`6ec9963359a3e1f7e00a24fc66f4e06a9f0e567e29e7185af60400bf873ae4ec`;
complete actual native pass
`116f63431acc72a3ea36369247a7a98e3244483ce9a14541c0dce7f6915aeb52`;
public isolated build/help
`475b5e70349e5667d5f826c2209205f1a180bfabc3f3cc1a202b67a8082a965d`.
