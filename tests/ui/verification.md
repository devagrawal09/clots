# Retained-record, event and row-interval contracts

The native UI gate directly drives the actual retained records and projection.

- 13 malformed structural tapes start with valid observable writes; the
  whole tape must reject, leave the previous revision and records intact,
  and preserve the still-valid previous event. The same revision then
  accepts a valid row change. Cases include invalid ownership, generation,
  key, anchor, list metadata and multiple physical row roots.
- Nine altered routed-event coordinates are independently refused. Fresh
  events work after retained row movement; ancestor disable suppresses
  activation; retired old handles cannot target a newly mounted row
  with the same logical key.
- Every permutation of four rows with heights 0, 2, 3 and 1 is exercised.
  For each of the 24 permutations, independent cumulative-height arithmetic
  checks four rank records and twelve half-point seek positions plus the
  closed outer bounds. Zero-width logical intervals never receive a hit.
  This is a finite actual execution, not proof for arbitrary row counts,
  dense updates or floating-point heights.

Pinned native release baseline passed all new contracts and the existing
400×80 input/request and 180×60 rebuilt/retained comparisons (zero wrong).
Two independently compiled disposable UI faults must produce the exact
semantic witness, rather than a compile failure or unrelated crash:

- Remove actual event key comparison: forged key is wrongly accepted.
- Replace the half-open row end comparison with inclusive: point 4 (in
  half-point coordinates) returns rank 1 instead of expected rank 2.

Both rejected with the stated witness and assertion failure. Structural
tape mutation detection, other authorization mutants and larger layout
domains remain open. No OS/window/paint claim.

Run the ordinary tests/ui/check.mjs OUT and tests/ui/verify-mutants.mjs
with pinned setup. Each mutant is applied only in the test build's copy,
never to source implementation.
