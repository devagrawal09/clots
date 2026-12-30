# Bounded writes and typed read observations

The native contract in docs/engine.md § State and updates is that ordinary
reads observe committed state, functional updater arguments observe earlier
draft writes, and a turn publishes final writes together. The RX checker
also refuses a direct stale-own-source read (W-4); `invalid.rx` must fail
with STALE_OWN_READ. The legal positive fixture captures the old value
before direct writes, and refers to the source separately from the updater
argument inside legal functional callbacks.

Independent finite oracle: two legal button presses maximum, each button
offered again while disabled. Plain-then-plain and functional-then-plain
are last-write-wins from the captured old scalar. Plain-then-functional
add the draft and committed scalar; field writes do the same through a
store location, leaving its sibling field unchanged. List assignment then
functional append preserve both additions and use the old computed length;
a typed `.at(2) ?? 0` read changes from absent to present on the first
list turn; it stays at the same observed value on the second. No unchecked
indexing or unknown record key; no assertion about evaluation counts,
identity, heap aliasing, async hold/net-zero, optimistic writes or
unbounded traces. This checks observed values and the named refusal, not
all record/extent/missing-read internal machinery.

Run `node tests/native-verify-writes/check.mjs` with the normal pinned
native setup. Actual generated App/Records on every legal or illegal
offered edge, using Blood verify explore/conform the same way as the
other finite suites. No browser, OS event timing or product patches.
Two exact test-only mutations change the real lowered first functional
argument to a committed read, or the separate captured read to a draft
read. Both must cause actual ConformDrift. The mutation is deliberately
localized to one lowered pair for attribution; no claim the test catches
every incorrect implementation.

Source generation, named rejection and unique mutation target verified
on frozen product d99ef925 (product files identical to fetched main
0baae8c). Blood 0.0.25 Linux release receipt: all three variants built on
the first attempt. Model explored 16 states, 25 legal edges (depth 2),
55 offered refused edges. The original generated native SUT returned
`CONFORM Proved: 16 states, 25 checked edges, depth 2`. Both separately
compiled exact mutations returned `CONFORM Violated: native-writes Plain
then functional conform.drift` with a one-step `Plain then functional`
witness. The independent model expects N:8 after that step from 3,
with earlier draft value 5 and captured committed value 3. The native
proof returned drift, not the concrete observed numeric fields;
do not infer the mutant output from the source edit alone. The overall
runner exit 0 requires both intentional mutation failures and the named
STALE_OWN_READ refusal. No production source or oracle changed.
The graph result is reset-based projected shortest-prefix conformance,
not exhaustive over unbounded concrete histories.
