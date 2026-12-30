# Nested error ownership and keyed loading

One root-owned standing question, one persistent shell, an outer error
region with an unaffected peer text, and a keyed loading region. The
primary arm also registers the inner error region; the outer-only
control lacks that one inner catcher. One model parameter therefore
chooses the expected error owner without reading generator internals.

Three request generations maximum, no overlapping requests. Start with
initial loading; both outcomes. After a settled first success allow a new
key (1→2), which reopens only the loading fallback, or same-key refresh.
After any settled result allow a same-key retry within that budget.
Same-key retry retains old successful content or the accepted error
fallback until the next success/failure. Include consumed-ID duplicate
replies. This is the native contract in docs/engine.md (loading on(key),
nearest error, retry left mounted). The source has no ordinary outside
read of answer that could hold its keyed loading region. Observe actual
typed method, key argument and learned transport IDs, request membership,
one actual attached view marker, exact generation-specific failure text,
outer peer and persistent shell. Inner catcher keeps peer visible on error;
outer-only catcher hides its peer on error and shows its own marker. A
single mutation disables the actual generated inner fallback predicate,
which must witness ConformDrift. No claim that identical visual markers
prove retained instance identity; this test does not observe local state
lifetime, simultaneous failures from two questions, outside-hold
behavior, async pending? propagation or unbounded histories.

Run `node tests/native-verify-boundaries/check.mjs inner`, then
`... outer`, then `... mutant`, with the pinned native toolchain. Both
fixtures type/generate successfully, typed host signature and exact
mutation target confirmed on frozen d99ef925. Blood 0.0.25 Linux release receipt: all three actual executables
compiled first attempt. Each model explored 18 states, 23 legal edges,
depth 5, and 66 offered refused edges. Both inner-catcher and outer-only
baselines returned `CONFORM Proved: 18 states, 23 checked edges, depth 5`.
Disabling the exact generated inner fallback predicate returned
`CONFORM Violated: native-boundary reply 1 false conform.drift`, a
one-step witness `reply 1 false`. The proof reports a differing
transition rather than the concrete projected visual fields; do not
assign an unobserved mutant fallback owner. All three source arm runners
returned exit 0, the mutation because intentional drift was required.
These are finite projected shortest-prefix conformance results, not
exhaustive over arbitrary concrete histories. No product code changes.
