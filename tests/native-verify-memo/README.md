# Native record-producing memo actual-read and owner lifetime verification

The authored memo computes a one-record list from exactly one of two source
values, based on a branch selector. This list is intentionally **unkeyed**:
evaluating the object literal creates a fresh record identity, whereas reading
the cached memo retains it. The single row owns a local visit counter and a
real native button handle. The intended rules come from docs/engine.md State
and updates, points 2 and 3, not current implementation details.

Independent expected example:
- Initially left=0, right=10, branch L, row 0, visits 0, lifetime 1.
- Visit → visits 1, same row handle.
- Increment inactive right → right 11, row 0, visits 1, same row handle.
- Same-value left or right setter → no owner change.
- Increment active left → left 1, row 1, visits 0, new handle/lifetime.
- Switch to R → row 11, visits 0, new handle/lifetime.
- Increment now-inactive left → row 11, visits retained.
- Switch back → current left, fresh record and row lifetime.

The finite model tracks only authored source scalars, active branch, result,
local counter and observed owner replacements. It explicitly expects a
replacement after active source version changes or branch switches, not after
inactive or same-value writes. No RX array indexing, absent values or
nullable/unchecked type policies. Branch values intentionally cannot coincide.

The SUT runs generated App.start and App.click, actual retained Records.apply,
observes attached source/row text, and counts real replacements of the row
button's complete generation-stamped Handle; it never uses engine memo
versions or dependency tables as expected results. Missing/duplicate/output
type mismatches are distinct invalid observations. Disabled controls at the
authored limits are offered illegal actions and must refuse without visible
changes.

Bounds: each source increments twice, branch switches twice, at most two
local visits per row lifetime; same-value writes are self-loop transitions.
Model cap 4096, non-Proved baseline fails closed. Conform checks every reachable
finite model edge and each offered illegal action from its shortest concrete
reset prefix, not full concrete-heap refinement; neither asynchronous staged
memos, keyed projections, nested records, layout nor timing are claimed.

Two negative controls change the real memo_changed function: suppress its
dirty return (stale active dependencies), or promote its clean return (eager
recompute). Each must return ConformDrift, not build failure or timeout. Source
generation and exact mutation location checked.

Pinned Blood 0.0.25: model and actual generated native conformance Proved
189 states, 828 legal edges, 306 offered refusal edges. Model exploration
depth 9; conform reports representative BFS depth 8. The stale mutation
produced ConformDrift at Inc left (initial active input); the eager mutation
produced ConformDrift at Inc right (initial inactive input). Both real mutated
release runs exited 0 only because their expected violation was observed.
No product source changed.
