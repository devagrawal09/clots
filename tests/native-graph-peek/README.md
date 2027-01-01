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

The 90 reference checkpoints include 11 intentionally nonconforming diagnostic
frames. The 11 positive arms compare 79 checkpoints (73 prior positive, six
seeded now independently verified by native-first-paint): initial pending,
no subscription, independently triggered reevaluation, healthy-first,
uncaught/caught errors, nested lexical ordering despite reversed response
order, downstream memo and latest consumer, mixed tracked-left failure with
the later sampled question still held, and an unused memo that cannot affect
an unrelated readout. The two mutations execute 17 further native checkpoints.

## Explicit open diagnostics

    node --conditions=browser tests/native-graph-peek/check.mjs sampled-left

This intentionally returns nonzero on the observed prior defect; it is
not part of the positive all command. It has one prior discrepancy:
when an independent Tick samples the failed left operand and a tracked right
operand remains in its initial load, native still shows pending instead of
the caught A. The formerly diagnostic first-paint seed now matches all six
checkpoints after the separate standing-question value fix; it is included
in all. Other combinations of pending?,
speculative/latest forecasts, and arbitrary first-absence ordering remain
outside this finite proof. No held write-back or OS presentation claim.
