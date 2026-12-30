# Two suspended continuations with retired child owner

Native engine contract: an action saves lexical bindings/catch destination
at each await, and resumes exactly once by request ID even if its original
control no longer exists (docs/engine.md, Host turns and action settlement).
No claim about how unreachable storage is reclaimed or whether a write
to a retired cell is internally discarded; it must never change a new
owner's visible local state.

The child itself defines the action and local state, not a root action
called by a child. Start on the child with local 7; one edit to 9;
launch once. Its first typed request uses captured 9. First success 10
must issue a distinct typed second request 19; second success 20
settles root result 39. First failure goes to its own catch, no second
request, result 109; second failure goes to inner catch, result 99.
Progress writes hold the ordinary root result until final settlement;
latest observes 9 then 19. Completion increments the root Done once
via functional update. This tests first/second success/failure and
offered duplicate replies to already-consumed IDs. One optional owner
retirement at either await, optional re-entry during or after the hold.
Retained controls yield old local final 59/69/79 depending outcome;
a new mount always starts 7 and must remain 7 on the old reply. The
adapter verifies actual generation-stamped old/new Run button identity,
actual attached Local, Result, Truth and Done text, and observed host
request IDs/args (not model-injected IDs). No new Run or extra edits,
no concurrent second invocation, no stale UI event attempts, no actual
host thread, no browser, no arbitrary history proof.

Mutation changes the uniquely lowered argument of the second await to
the first answer alone, dropping the captured seed. Actual boundary
observation must witness ConformDrift (a capture/transport mutant, not
a retirement-specific allocation fault). Source fixture generation, strict host signature and exact mutation
target preflight passed on frozen d99ef925. Both native Blood 0.0.25
Linux release executables compiled first attempt. Model explored 17
states, 21 legal edges, depth 6, and 36 offered refused edges. Actual
generated baseline returned `CONFORM Proved: 17 states, 21 checked edges,
depth 6`. The exact second-await capture omission mutant returned
`CONFORM Violated: native-retired-action reply 1 true conform.drift`,
with three-step witness `edit; run; reply 1 true`. The independent model
requires the second request argument 19 (captured edited local 9 plus
first reply 10); the proof reports a differing transition, not concrete
mutant observed fields. That witness is a capture/transport failure,
not proof the mutation specifically targets retirement storage.
Overall runner exit 0 requires the actual intended mutation violation.
Run `node tests/native-verify-retired-action/check.mjs` with pinned
toolchain. This is finite projected shortest-prefix conformance, not
universal proof over arbitrary histories. No product changes.
