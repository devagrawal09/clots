# Nested catch continuation after real awaits

RX R-f-7 (imperative failed named read), lexical ordinary catch, and action
settlement: a failure in a resumed catch reaches its enclosing catch, and the
ordinary tail after that enclosing catch executes exactly once. Writes already
staged in the action settle together with its continued writes; skipped paths
must not run.

This fixture was admitted/generated and passed actual native release execution
on published main 8b3146e1/tree b7a11f4 without any product changes. It is a
conformance test, not a shipped-app bug report.

The reference copies the authored equation/action source into the pinned
independent RX interpreter, replacing only typed host invocations with
controlled fetch inputs and native display markup with equivalent text. Two
clean reference runs give identical 17 checkpoints and confirm the exact
outstanding flight keys. Native proof uses actual typed host request IDs
and real routed press on the Loop, validates each pending request's argument
and exact absence of extra work, then accepts each reply. Root control and
readout handles stay retained.

| Arms | First ping held | Second ping held | Final ledger / inner / outer |
| --- | --- | --- | --- |
| Successful A, failed B | 0 / idle / idle | not entered | 1001101 / idle / idle |
| Failed A, successful B | 0 / idle / idle | 0 / idle / idle | 1010111 / A / idle |
| Failed A, failed B | 0 / idle / idle | 0 / idle / idle | 1100011 / A / B |

The runner compares all 17 actual native checkpoint readouts with pinned
reference frames. The two healthy controls must pass before the compiled
mutation can be accepted. The mutation removes the terminating transfer from
the enclosing catch of the *second resumed continuation* in generated Blood;
all preceding frames and both controls must remain identical, then the
both-failed arm must expose the exact duplicate tail ledger 2100111 (with
Inner A and Outer B) and trap at its frame assertion. A compile failure,
arbitrary trap, or timeout is not mutation detection.

Run after scripts/setup.sh with pinned Blood v0.0.25:

    node --conditions=browser tests/native-nested-await-catch/check.mjs native
    node --conditions=browser tests/native-nested-await-catch/check.mjs mutant-tail

This does not prove arbitrary nested action histories, typed catch classes,
finally, direct rejected ping, first pending snapshots, effect cleanup,
physical transport or OS presentation. No held write-back logic changes.
