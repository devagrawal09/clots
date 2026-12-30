# Native held and retired owner verification

Run `node tests/native-verify-owners/check.mjs` with the pinned Blood
setup; optional mode `held` or `retired`. The two ordinary checked RX
programs generate actual native release executables with ordinary typed
host methods. The driver controls the generated request queue by ID,
calls the real generated host codec and typed Host implementation, and
delivers its Result through App.accept. Observed screen facts are actual
sealed Tape→Records publications, plus live handle identity and sibling
order. This is a finite deterministic trace suite, not a graph proof.

Blood 0.0.25 Linux release receipt: both executables compiled on the
first attempt, all 8 histories passed, runner exit 0.

## Held creation (4 histories)

Cross successful/rejected gate reply with an unrelated outside source
unchanged/advanced while held. On actual held action, published seed
remains 10 while latest seed is 20; new branch and both list owners are
not yet visible. Outside advance changes outside from 1 to 2 without
publishing the held values. After reply, seed 30 (success) or 40 (error)
is published; the branch and row-local start values reflect the creation
sample (120,121,122), not the completion-time root or outside value.
Counter edit and reversal preserve retained row handles and the actual
sibling order changes. Explicit retirement makes old handles nonlive;
recreation samples the then-current value and gets new handles.

## Retired request (4 histories)

Cross old reply before/after replacement reply, and old success/error.
Retire a row with an outstanding standing question, restore the same
logical item as a new owner, and require a genuine distinct request
(token 11 vs 21, ID 1 vs 2). The old routed event with old revision is
refused while absent; old target with current revision is also refused
after replacement. The replacement receives a valid click and retains
its local count/handle. Both physical requests remain tracked after
retirement in all four observed histories. Both replies are accepted
(API true) and seal a tape (revision 5 then 6). The old result or old
error never reaches the replacement's published view. New answer 210
and edited local counter remain visible with the fresh owner. Pending
queue is empty at end.

No claim of transport cancellation, worker scheduling, absence of
any internal old result, browser parity, or arbitrary interleavings.
The old request's API acceptance is not current-owner UI publication.
The suite has no planted mutant of its own; other native model and heap
suites include mutation controls. No production code changed.
