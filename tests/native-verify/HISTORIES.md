# Alternative concrete histories for the native standing-question protocol

This extension reuses the existing QuestionModel and actual generated QuestionSut;
it does not implement another protocol or pretend to snapshot App/Records.
Each history starts with a fresh actual App and replays the ordered real
clicks/typed replies and native record tapes, comparing published state and
acceptance to the model after every step. No canonical-state or history
deduplication is used.

Finite bound:
- All maximal legal event sequences in the existing two-method standing
  question model, exactly six legal events each (one refresh per method and
  both generations' reply consumption; success/failure alternatives).
- In separate stages, all of those legal sequences with exactly one offered
  illegal reply/method action inserted at legal depth 0, 1 or 2. Every legal
  suffix is delivered after the refusal, so a latent internal mutation can
  surface on a later legal action. No refusal insertion at depths 3–6,
  multiple refusals, more refreshes or other protocol extensions.
- 100,000 complete traces hard cap per stage; if any stage reaches cap or a
  non-six-event terminal history, no complete result. Outer runner also has
  a bounded runtime; a timeout is not successful verification.

Counts distinguish distinct complete event sequences and terminal projected
worlds from replay step executions (which necessarily repeat prefixes on
fresh concrete resets). The latter are not claimed unique. Every maximal
legal trace is distinct. For the fixed model, the combinatorial expected
legal trace count is 12 per-method traces × 12 × binomial(6,3) = 2,880; the
native run must actually witness counts before reporting a pass.

Mutation control: on a wrong-method reply, leave public state and request
membership unchanged but clear the target's real question ticket before
returning false. A subsequent correct response can then be wrongly treated as
stale. The existing representative conform run should still Prove, because it
checks the refusal observation then resets before its next representative legal
edge; the full history run must produce a later concrete mismatch after an
inserted refusal, not at the refusal itself. This tests an additional
path-dependent failure class rather than reusing a stale guard mutant already
caught by representative conform. A compiler error, timeout, unexpected early
failure, or a surviving mutant fails this extension.

## Native receipt

Blood 0.0.25 Linux release; both variants compiled on the first attempt,
overall runner exit 0.

| Baseline stage | Complete distinct traces | Projected terminal worlds | Legal replay steps | Refusal replay steps |
|---|---:|---:|---:|---:|
| Legal only | 2,880 | 8 | 17,280 | 0 |
| One offered refusal at depth 0 | 5,760 | 8 | 34,560 | 5,760 |
| One offered refusal at depth 1 | 9,600 | 8 | 57,600 | 9,600 |
| One offered refusal at depth 2 | 13,824 | 8 | 82,944 | 13,824 |
| Total across disjoint trace stages | 32,064 | same 8 per stage | 192,384 | 29,184 |

No cap, nonterminal history or timeout in baseline; all 221,568 replay
steps (including repeated prefixes of fresh actual App instances) matched.
The existing representative check also Proved in both binaries, and the
mutation passed all 2,880 legal-only maximal histories. After 17 complete
augmented histories at depth 0, the next trace detected a *later* failure
at index 4, not at the inserted refusal:

    wrong method 1/1 [inserted refusal]
    refresh 0
    reply 0/1 true
    reply 0/2 true
    reply 1/1 true
    expected A(2,0,2) B(1,0,1) accepted=true tape=true
    actual   A(2,0,2) B(1,0,0) accepted=false tape=false

The outer SUT operation returned accepted=true in both expected and
actual at that step; the projected app reply acceptance and tape
publication disagreed, with B showing 0 instead of 1. The mutation
cleared a target's ticket despite returning false from the wrong-method
reply. The refused operation's visible state matched at the time; later
correct progress distinguishes the poisoned internal state. Mutation
depth 0 stage counts include 18 refusal and 106 legal replay steps
(partial failing trace included); later mutant stages intentionally not
run once a valid witness was found.

No new language policy, product source change, browser, OS timing, or
Snapshot copy assumption. The observed scope remains the explicit
finite 6-event model and single inserted refusals at depths 0–2.
Run `node tests/native-verify/check-histories.mjs` with normal pinned
toolchain; no product edits.
