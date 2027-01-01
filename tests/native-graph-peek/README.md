# Graph peek: availability without subscription

RX E-5 specifies that a reactive peek reads the current pass without adding an
input of the enclosing equation. The sampled value can be unavailable or an
error; neither is the language value undefined. R-f-4 catches errors, not
pending. A later sampled pending operand cannot mask an already selected
earlier lexical failure merely because native lowering evaluates that operand.

The three reference scripts run the pinned RX interpreter and copy the
authored equation declarations from the same native app source. Only the
synthetic host entry and markup text transport are replaced. This is a language
and native frame contract, not a DOM/browser parity test.

Run the actual native replay (with the pinned setup from scripts/setup.sh):

    node --conditions=browser tests/native-graph-peek/check.mjs all
    node --conditions=browser tests/native-graph-peek/check.mjs mutant-loading
    node --conditions=browser tests/native-graph-peek/check.mjs mutant-late

Each arm builds real generated Blood and exercises the retained native Loop
with actual typed reply IDs and routed controls. The independent Data and Tick
readouts, exact request counts, retained control handles, and every sample
frame must match. No compile refusal, trap or timeout counts as a mutation
detection. The two compiled mutations require precise sample discrepancies,
not a generic nonzero exit.

All 90 reference checkpoints now match the 12 actual native arms after
T16. This includes the formerly diagnostic sampled-left (all 11, specifically
`WhileOtherHeld` catches A rather than remaining pending), and the
separate seeded first-paint arm corrected by T14. Actual raw SHA-256
`de84525968f01322dc3c063f53105cf9608519915d80d6bbd54eb19d8dabf530`.
Both compiled mutations still require their identical original exact error
witnesses on the generalized availability rule (2 and 3 wrong rows in 17
actual mutation checkpoints), not weakened assertions.

The original positive and diagnostic receipts remain in docs/verification.md
as historical evidence. See tests/native-sampled-left for the separate
43 comparable mixed graph-availability checkpoints and one explicitly
excluded prior A/B ownership/publication diagnostic, no-Tick B edge,
and ordinary tracked status-only failure mutation. The latter diagnostic
is not a passing sample. Composite/derived pending?, speculative/latest
availability and arbitrary held/first-absence schedules remain outside the
finite proof. No held write-back or OS presentation claim.
