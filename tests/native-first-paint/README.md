# Standing question first-paint value (RX R-7)

A checked `await readData(args) -> v` supplies an available first value,
not an answered request, until the first accepted host result. A first
value can hold an input-driven replacement with its exposed pending verdict
still false. A real success (even an equal value) or failure ends first
paint. A quiet refresh does not reseed, and stale replies cannot answer.
An explicit `loading on(key)` still uses its normal re-arm policy.

This slice supports closed literal-based, type-checked value expressions
(including operations and nested literal arrays/records). Bindings, calls
and pending reads in the seed are named refusals, not silently discarded.
Dynamic initializer dependencies need a separate contract: the pinned
interpreter can hold a changed source default until first answer, while the
pinned compiler's loadingValue construction uses untrack. Seeded streams
retain their existing named refusal. More complex expressions unsupported
by ordinary value generation remain refused normally.

## Actual proof

- Exact old product fb50c26e, first test-only 061a6d0 and expanded baseline
  4c140ed: 54 native/reference checkpoints, seven seed-only discrepancies
  (initial and initial supersession), plus eleven shared named/direct
  pending verdict discrepancies per seed variant. Both release builds and
  all real host request ID/argument/physical result checks completed. Old
  stale result 99 was already ignored; it is not a new fix.
- Product 22258ca resolved all seven seed-only differences; the 22 prior
  probe-only discrepancies remained exact at that stage. The separate
  standing-question verdict product b987239 then closed all 22, so the
  normal runner now requires all 54 complete frames to match the reference.
  Historical rows remain in baseline-mismatches.json, not an allowed
  normal-output discrepancy list. All Data, Derived, Query, Tick, actual
  probes, root handles and request authority match. In seeded supersession,
  original 1 and replacement 2 are real distinct requests; stale 99 cannot
  publish; a replacement answer equal to the seed ends first paint and the
  next dependency refresh shows the actual pending verdict.
- Composite: six complete native and independent reference frames with a
  literal-based list of record values, computed id and label. Initial two
  rows become reversed accepted rows with both native keyed handles retained;
  quiet refresh, failure, retry and healthy recovery do not reseed.
- Rearm: six complete frames, a writable standing source with a computed
  closed record-field seed, explicit loading on query, distinct superseded
  request IDs, stale denial, equal first answer, and later refresh. Actual
  child handle retained through fallback and recovered content.
- The previous graph peek seeded diagnostic independently became six green
  native/reference checkpoints and joins the positive graph suite.

The former direct failure probe and named memo hold defects are resolved
for admitted named standing questions by the separate native-standing-verdict
suite. Their exact raw historical records remain. Broader composite/derived
pending propagation, dynamic defaults,
seeded streams, writes into seeded questions, arbitrary owner histories,
physical transport and OS presentation are not proved here.

## Commands

With pinned setup from scripts/setup.sh and Blood v0.0.25:

    node --conditions=browser tests/native-first-paint/check.mjs native
    node --conditions=browser tests/native-first-paint/check.mjs mutant-seed
    node --conditions=browser tests/native-first-paint/check-composite.mjs
    node --conditions=browser tests/native-first-paint/check-rearm.mjs

The compiled seed-omission mutation changes only the checked generated
question's stored initial value and initial status, while leaving request
authority and real host gates intact. It must reproduce the seven exact
original seed-only mismatches, with all other probe and later controls
now conforming. An arbitrary trap, timeout or
compile refusal is not a successful mutation. The unseeded control runs
unchanged in the normal command.

Explicit diagnostic replay: run `check.mjs baseline` only on the original
test-only baseline without the product fix. It requires the original 29
mismatches; on the corrected product it should fail. Source refusal checks
are natively included in normal and mutation commands.
