# Dedicated native drag surfaces: test-first contract

Dedicated public leaves (source admission and eight native release arms passed):

```rx
<dragHandle label="Drag card" payload={str(card.id)} />
<dropTarget label="Drop before card" onDrop={payload=>{move(payload)}} />
```

Both leaves have explicit label, optional disabled and ordinary native
style. Drag handle requires an exact string payload (including empty
string), drop target requires an ordinary checked callback (the arrow parameter is inferred; RX does not
accept a TypeScript parameter annotation in this arrow syntax). Neither is
an ordinary Button, Field or Toggle, has children, or offers app-authored
pointer events. Neither accepts normal click, keyboard activation,
automatic focus or a synthetic accessible press. The app must offer a
separate ordinary keyboard control for the same domain action. No
drag movement callback, drag preview, arbitrary payload types, external
drag, OS drag, automatic scrolling or browser compatibility.

Authority: primary Down on the exact current visible drag handle
captures its full live physical generation, owning instance/binding,
display key and payload identity. Native move does not send model
actions or acquire a durable target. A retained source may reorder
within its parent, but retirement (even same key recreated), detach,
disable, payload change (even changed back), rebind, Escape and blur cancel
irrevocably; existing click's compatible atomic remap is not applied.
On primary Up, current frontmost clipped native hit identifies a valid
drop target only; no lower target fallback on an explicit disabled
drop surface or current native blocker. Do not claim arbitrary
noninteractive paint occlusion beyond the actual hit model. The target
is acquired only on Up, so a newly recreated but currently visible
enabled target can be valid. One release consumes the gesture before
app delivery. A Drop carries both actual source and target authority;
dispatch revalidates full generations and revision, and copies the
exact still-matching source payload from retained records, not untrusted
event bytes or AX label. The payload stores exact RX UTF-16 units in a
separate retained byte span, not lossy visible text or an accessibility name. No old event is retargeted by stable key.
Use a named independent semantic Drop action, not a fake pointer press.

Current pinned source baseline:
`node --conditions=browser tests/native-drag-contract/check-source.mjs red`
actually rejects both leaves and the composed fixture by name.
After implementation, the enabled source gate must admit the typed
leaf syntax and reject missing/wrong payload/handler, children,
ordinary-button onDrop and generic pointer properties. The independent
actual native runner is `node --conditions=browser tests/native-drag-contract/check.mjs all`.
It builds one release executable and separately attempts all eight arms:

- ordinary: genuine Down/Move/Up, one Drop and exact Unicode payload,
  repeated Up no duplicate; same-surface, ordinary-target and
  ordinary-source negatives, actual inaccessible leaf focus/press
  negative, independently authored button/Enter control positive.
- retained: actual keyed source reorders and moves geometrically during
  hold, retaining marked row and physical handle; current Y drop once.
- canceled: actual disable/re-enable, same-owner payload change/restore,
  retired/recreated source, blur and outside Up each produce no drop;
  later fresh empty payload and unmatched surrogate unit equality gestures
  succeed. Also attempt a disabled source directly and cancel with Escape.
- target: disabled surface rejects; target removed/recreated before
  release is current valid target only, when its actual new handle
  and geometry are witnessed.
- clip: exact retained target pose has no intersection with scroll
  clip; release at its raw position inside the host is rejected.
  Native wheel reveals it with positive geometry; fresh drag succeeds.
- stale: actual Drop held before app dispatch, then unrelated publish
  and stale event refusal; actual previously routed source-retired
  and target-retired events deliberately re-stamped in test only must
  still fail authority checks, followed by fresh valid gesture.
- malformed: actual generated App/Loop starts healthy, then each tape
  contains a valid text prefix and valid payload update followed by an
  odd-length, out-of-range or wrong-port DragPayload. Each entire tape
  must reject with no revision, visible prefix, source payload generation
  or arena-length change. A real routed Drop with the source's Pick but
  the other live source's StringId is rejected by projection and App;
  the original actual Drop remains accepted with exact A payload.
- overlap: separate six-node native Catalog and explicitly overlapping
  geometry (the RX leaves do not expose arbitrary overlapping layout).
  Actual Records, Projection BVH and native HostEvent routing test that
  the frontmost target wins, an explicitly disabled frontmost surface
  does not fall through to a still-hittable lower target, an ancestor
  disables both targets, and a disabled source ancestor prevents a
  gesture despite a valid target. No injected or mocked hit table.

The authority oracle tests revision, current generation, binding and
matching payload ID. It is not a cryptographic gesture nonce and does not
claim to reject a fabricated event containing every exact current valid
authority. The eight-arm actual native proof includes these supplemental controls.

All events use actual native Loop/Records or the real native Projection,
generation and geometry, not
a parallel state engine. The test checks exact emitted Drop count,
actual accepted actions and displayed domain counter, payload, ordinary
button counter and local row state. It does not infer no action from
time or require a new paint. The historical test-first baseline refused this source by name. The current
source gate and actual eight-arm release proof pass on 311e9f5 (tree
2b149cfb), raw SHA-256
`a1165d3b75fd676ca79ff425342da3f146a5c3b0da81eb017005d1c6274978e0`.
The final b78f856 proof (with exact mutation witness marker) also
passes all eight arms; raw SHA-256
`c644de3e3212470619c5870a68eac903e6ce30ec3e6ee04e6fc594386fae4bea`.
No OS window, presentation, browser or arbitrary geometry proof.

## Actual release mutation control

`node --conditions=browser tests/native-drag-contract/mutants.mjs`
copies the actual UI package and removes exactly the consume-on-release
assignment from the real primary Up path. The unchanged ordinary proof
must first accept the exact A payload and then detect an actual second
Drop on repeated Up. The runner requires the precise duplicate-count
witness and rejects compile failure, arbitrary trap or timeout as
evidence. Actual compiled mutant emits exactly one duplicate Drop after the
first accepted payload; oracle traps101, runner exits0. Raw SHA-256
`2289af8727e9c4b5e20ea598f415636d90f4e55928854629c30009ceba2a0e4c`.
`--source-only` verifies only the exact anchored replacement.
