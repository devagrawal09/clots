# Standing-question pending verdict (RX R-9 / H-9)

A pending? read of an admitted named standing question observes its verdict,
not the retained value, ordinary read, or transaction hold. First load
without a value is unavailable; an explicit first-paint default exposes
false until an accepted answer. After an answer, a dependency-triggered
question exposes true, even when the prior answer was a failure. A quiet
re-ask exposes false even if it transfers an already-held ordinary
transaction. Every accepted success (including equal values) or failure
clears the verdict. A stale reply has no authority to write it.

The question owns a separate ordinary signal cell, rooted through its
existing metadata, so memo invalidation/equality use the existing cell
protocol. The direct and named verdict read that cell; they do not
subscribe to the data's failure or count as ordinary outside readers of a
loading re-arm. Ordinary data holding remains unchanged.

## Proof and finite scope

Independent pinned RX reference and actual compiled native frames:

- Baseline product 09aeee5, test-only b3af087: 28 completed checkpoints,
  16 mismatches exclusively in direct/memo pending readouts. Ordinary
  Query/Tick/Data and typed request authority all agree.
- Expanded baseline6ef3b7e: 41 pinned reference checkpoints, 42 native
  checkpoints. One extra native frame records a physically outstanding
  same-argument superseded request; the interpreter reference has one
  current named flight. Exact 21 differences: 20 pending-readout differences
  and one loading on(query) re-arm incorrectly held because its outside
  probes counted as ordinary data readers.
- Product b987239: all 42 actual native checkpoints match their reference
  frame and physical request observations; exact retained controls. The
  named verdict memo has one actual read of the separate status signal.
  Actual two request IDs for different keys and two physical same-argument
  IDs for quiet replacement, stale replies denied with no new tape/revision.
  During ordinary dependency hold the old visible data remains; quiet
  replacement changes both verdicts false without releasing that hold.
  During explicit loading re-arm the old visible data hides and the new
  query publishes, while both outside probes are true.
- Prior native-first-paint 54 checkpoints now all agree, including the
  previously exact 22 probe-only differences. The earlier seven seed-only
  mutation differences remain the only seed-omission witness.

Actual typed request IDs, arguments and responses are matched by the native
test; a pending or ignored response is never inferred from time. The
interpreter mapping copies the authored declarations and only substitutes
synthetic fetch and equivalent text markup.

The compiled old-value-edge mutation must reproduce the exact 21 measured
prior differences, including the false ordinary-reader re-arm. A second
mutation skips the verdict update on rejected answers: both healthy/equal
and quiet controls must complete, while first failure retains pending and
two held dependency failures retain true. The wrapper accepts only those
three exact discrepancies. No compile refusal, arbitrary trap or timeout is
mutation detection.

This is direct pending? of named standing questions, including a named memo
of that read. It does NOT claim support for composite pending? expressions,
general derived pending rows, all latest/peek combinations, arbitrary
invalidation/settlement schedules, probe-only ownership of a hypothetical
question with no ordinary data reader, held-value write-back/netting, or
physical host/OS presentation. The separate reference-only probe-only
control is retained outside the product gate and is not a native claim.
Supported standing streams share the question verdict state. The separate
typed stream App proof verifies 10 independent pinned reference checkpoints
and 11 actual native frames (one additional canceled old packet):
first/later item false, dependency rearm true, quiet refresh false, accepted
terminal failure false, dependency-driven recovery true then false.
Actual subscription IDs, sequence and canceled authority are observed;
this is not a producer-thread or physical transport test. Existing stream
36-checkpoint and duplicate-packet mutation controls also pass.

## Replay

    node --conditions=browser tests/native-standing-verdict/check.mjs native
    node --conditions=browser tests/native-standing-verdict/check.mjs mutant-read
    node --conditions=browser tests/native-standing-verdict/check.mjs mutant-failure
    node --conditions=browser tests/native-standing-verdict/check-stream.mjs

Pinned Blood/RX prerequisites: scripts/setup.sh. Baseline raw histories are
retained in baseline-mismatches.json and private receipts; the current normal
gate accepts no known differences.
