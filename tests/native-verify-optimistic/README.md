# Optimistic row edits, held truth and rebasing

Native contract (docs/engine.md, Host turns and action settlement): an
optimistic functional setter applies to the preceding displayed guess;
plain writes and actual reply/catch writes stay in their truth draft;
joined waits settle together; resumption sees the live truth draft and
must not restore a deleted row. Rejection preserves ordinary pre-await
writes and runs the matching catch. This fixture uses the pinned RX
spelling `optimistic` and legal constant question syntax `source rows =
...` (ST-5). `invalid.rx` must be rejected by OPTIMISTIC_NO_QUESTION.

Two actions with one typed numeric host method, IDs/arguments 1 and 2,
each launched at most once. Each guesses +100 on its own row, adds a
positive held ledger unit, then on successful reply increments the
truth value by 10 or 20; rejection does a distinct +30/+60 catch write.
Both may overlap, or either can settle before the other starts. The
same row-list and ledger ensure overlapping waits join. Offer both
reply orders and both outcomes, duplicate replies, one unrelated turn,
and one deletion of row A *only while both requests are held*. A normal
deletion while the joined change is held remains hidden in the displayed
guess until settlement; its independently authored ordinary marker and
latest marker establish staged deletion. The final view must not revive
A, even if A's success or catch runs after deletion. Neither action can
restore A through a functional map over the actual remaining truth rows.

Oracle compares actual retained text and actual typed outstanding request
IDs, not hidden engine cells: visible row values/count, ordinary/latest
ledger and ordinary/latest removal markers, unrelated value. Public
ledger arithmetic uniquely separates A and B reply deltas for these
finite outcomes. No unchecked indexing (question list uses a typed
optional find); no dependency/effect log, no claims about latest on an
optimistically guessed source (latest is used only on the plain ledger
and removal marker). The optional delete is only offered during the
both-held interval; no claim that other deletion points are invalid.
All authored pre-await numeric changes positive; no targeted net-zero
hold test. No real host thread, UI timing, question refresh or nested
boundary assertions in this slice.

Two exact real generated mutations: use cell.next instead of the
preceding displayed guess in the optimistic argument selector; use the
committed/displayed list instead of the draft for the actual first
successful resumed functional updater. Require ConformDrift. The latter
is a layer-selection mutant, not specifically a delete-resurrection-only
fault; state observations in deletion branches are the direct rebase
check. No product changes.

Run `node tests/native-verify-optimistic/check.mjs` using the normal
pinned native environment. Source generation, host signature, named
refusal and unique mutation target preflight pass on frozen d99ef925.
Blood 0.0.25 Linux release receipt: all three separate executables
compiled on the first attempt. Model explored 58 states, 119 legal edges,
depth 6, plus 128 offered refused edges. Actual generated baseline
returned `CONFORM Proved: 58 states, 119 checked edges, depth 6`.
Both intended mutants were detected:
- Actual optimistic argument selection using draft truth instead of
  preceding guess: `start 1 conform.drift`, witness `start 0; start 1`.
- Actual resumed functional updater using committed/displayed instead of
  truth draft: `reply 0 true conform.drift`, witness `start 0; reply 0 true`.

The proof reports the exact differing transition and witness, not the
concrete actual numeric fields. Do not infer that either mutant's first
failure demonstrates deletion resurrection; the deletion paths are
separately covered by original conformance. The runner exit 0 requires
both intentional mutation violations and OPTIMISTIC_NO_QUESTION refusal.
This is bounded projected shortest-prefix conformance, not exhaustive
over arbitrary concrete histories. Product files unchanged.
