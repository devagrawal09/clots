# Bounded native action continuations

Two independent actions both call the same typed host method with distinct
captured numeric arguments. Each stages a plain write before await, uses its
own reply plus the captured argument on success, writes a distinct value after
catch, and marks completion after either path. An unrelated local update is
possible before, during or after either action.

The model declares the native contract: a pre-await write must remain hidden
for those held changes; accepted success/failure publishes only its own
continued writes and after-catch marker; the other action's wait and value
remain independent, and unrelated reads/writes are not delayed. Both request
orders and all response outcomes are explored. Duplicate delivery and wrong
typed variant of the actual outstanding or consumed request ID are offered
illegal actions. Observation comes from real generated App.start/click/accept,
request arguments/IDs and attached Records text. No browser or timing.

Bounds: one launch per action, one unrelated increment, no repeated writes to
the same cell between different actions, no optimistic guesses, multiple await
steps, removal, worker mailbox I/O, or unbounded liveness. Conformance uses
Blood verify's closed reachable model and shortest concrete replay prefix;
it does not prove all hidden heap histories. Model cap 1024; all non-Proved
baseline outcomes fail. Real generated action wait-decrement is removed for
one mutation; only actual ConformDrift witness counts as a catch.

Run with pinned Blood/RX via `node tests/native-verify-actions/check.mjs`.
Pinned Blood 0.0.25: model and actual generated-engine conformance Proved
32 states, 64 legal transitions, depth 5, with 112 additional offered illegal
refusal edges checked. The actual generated wait-release deletion mutation was
caught as ConformDrift on the 2-step witness Start A, successful reply A.
Both release runs exit0; no product code modifications.
