# Native seeded folds and flatMap

An ordinary explicitly seeded list.reduce evaluates its seed once,
visits items in list order and passes accumulator, row, index and list.
An empty list returns the seed. One-level flatMap appends scalar values
and expands returned lists exactly one level; nested lists stay nested.
Both share existing checked expressions, reads, drafts and value
operations. Unseeded reduce is a named refusal, and unrelated concat
remains refused. There is no new runtime or app-specific path.

The actual Invoice fixture uses typed scalar and record folds,
order-sensitive accumulation, independent seed changes, callback index
and collection args, scalar/mixed/list/nested flatten, native
search/reverse/clear/reinsert, and a two-write fee ledger combining
these operations through a functional setter's draft. Replay
`node tests/native-collections/check.mjs`. It includes real source
admission and uses the native Loop, controlled field editing and
committed presentation. On the older production tree 0ae8128, the
first attempt correctly exposed a harness issue: an empty IME commit
does not represent deletion. The subsequent native Backspace correction
passed both targeted runs and that tree's then-current eleven-group
native gate. Those results are historical, not a pass on today's larger
gate.

The new compact `fold-proof.mjs` checks the actual native App/Records
through four independent checkpoints: Fold423, Fold523, Fold5, Fold6;
the unrelated Flat2|12|3|13 remains until clear, then Flat:. The fault
control compiles disposable generated code with exactly one ordinary
accumulator assignment omitted. The mutant must observe Fold4 with the
correct flatMap result; a trap, build failure or arbitrary different
value does not count as a catch.

On the updated style base, contract-first generation refused the two
operations. Actual fixed reader/Invoice generation, three refusal
controls, strict TypeScript and the exact unique fold mutation target
passed. Native workflow, native baseline/fault control on this new
source and full combined gate remain unmeasured.

The current port starts from exact published OpenCode `98e1894a`
(tree `c6f02dfe`). Tests-first red still names nine calls. Strict TS,
actual whole Invoice generation, three refusal controls, four lexical
refusals and compact fold source/exact one mutation target pass. Strict
operation census both sides is green; only seeded reduce and flatMap
change across 129 cases (127 exact selected fields unchanged).
Run `node --conditions=browser tests/native-collections/check.mjs --source-only`
and `node --conditions=browser tests/native-collections/fold-proof.mjs --source-only`
without Blood to repeat the checked source controls.

Focused native release results on exact `9ec1bec342a56d37d6e53910b268d91dcd87639e`
(tree `1a26466b6831dd0d9e6060043418c46f6d12c010`), Blood 0.0.25
and pinned RX/Node24: all three native modes passed. The actual Invoice
Loop/Records replay checks nine ordered states (initial, quantity
increase, matching and missing search, adjustment, clear search,
reverse, clear, add), each with eight independent exact total/order/
flatMap/fee labels plus selected row and draft-fee assertions. Exit 0;
raw receipt SHA-256
`15961640c86ea97d99fe1a6cdefb321cf32732c2b1c0e0006ee63569fb8fb539`.
The compact independent baseline observed Fold423 → Fold523 → Fold5 →
Fold6 with ordered flatMap retained/emptied as expected. The exact
compiled accumulator omission observed **Fold4 instead of Fold423** and
the correct flatMap control; both builds and the expected mutant witness
exited 0. Combined compact receipt SHA-256
`d80a497a29e5a4d19e3ecab37221ea3076c4ac7db35fa1ff26a4a45b6d3c7997`.
These are focused actual native results, not arbitrary lists/overloads,
effectful callbacks, platform window, or full 65-command regression
evidence. The enlarged native gate remains pending.
