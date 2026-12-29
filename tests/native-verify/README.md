# Native standing questions: bounded model and generated engine conformance

Run `node tests/native-verify/check.mjs` with the repo's pinned Blood and RX
toolchain. This builds a genuine generated App in release mode, three times: an
unchanged generator output and two deliberately broken protocol guards.
The small RX app has two independent standing typed numeric questions.
No web fixture, browser recording, scheduling sleeps or host I/O is involved.

## Contract before implementation

* Each question launches exactly one request at mount, before showing any answer.
* A refresh starts one new request for that question; it does not reissue or
  erase the peer's request or published value. While waiting, the currently
  visible loading/error/value branch remains.
* The newest generation alone may publish its own success or failure.
  A stale already-outstanding response is drained but not accepted as a value
  update. A consumed response ID or a wrong method is refused without changing
  any observed value or outstanding request.
* Reply order of the two independent question methods has no special priority.
  Accepting one response leaves the peer's visible value and pending requests
  alone. Error and successful retry are distinguished by separate rendered text.

The explicit state has, per question, an observed launch count, outstanding
generation bitmask, and rendered status/generation. Two bits record the
most recent accepted/drained response and whether the actual action emitted a
sealed tape. The stale-drain edge must not emit a tape; duplicate or wrong-method
refusal leaves the projected data and request membership unchanged.
The finite bound is **one refresh per question**, two generations each, both
success and failure possibilities, arbitrary order inside that bound. No
same-method aliasing, actions, owner removal, unbounded retries, clock,
worker-thread or liveness proof. Terminal states have no new work; deadlock
checking is therefore disabled. At most 4096 model states; Bounded/Unknown
fails the gate, never counts as proof.

`verify.spec.try_explore` checks the model's generation/publication invariants.
`try_conform` drives every reachable model edge and offered illegal duplicate
or method mismatch from its shortest concrete reset prefix. It invokes
the actual generated App.start, App.click, App.accept and retained
Records.apply; the adapter only observes actual wire IDs, pending request
ownership, accept return values and attached native text. It does not implement
a second transition engine. Pure Records are used before layout/host rendering,
so the conformance trait requires no ambient capability. This is exhaustive
conformance for this finite projection and the documented shortest-prefix
engine, not snapshot refinement over every possible concrete heap history.

The negative controls remove one exact guard each from the generated source
(single uniquely matched lines).
- Stale-ticket guard removal must return a ConformDrift witness.
- Method-variant guard removal must return a ConformAccepted witness.
Neither a crash, timeout, failure in the model, nor Unknown counts.

Pinned Blood 0.0.25 result: **191 states, 598 legal edges, depth 6,
1,530 offered refused edges**; model and real-engine conform both Proved.
Stale mutant witness: refresh A, then success reply for generation 1.
Wrong-method mutant witness: initial A request answered as method B.
These are projected finite conformance results, not an unbounded implementation
proof or a claim that all underlying runtime histories/geometry are verified.
