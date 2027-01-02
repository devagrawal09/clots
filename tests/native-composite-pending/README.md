# Composite pending verdict: observation without an ordinary hold

A composite `pending? expression` observes the pending status of actual
reads in the probe's scope, including a sampled read, without making it
an ordinary hold or propagating its failure/loading to the verdict's
reader. The enclosing tracking scope owns the probe subscription; an
outer `peek` of the verdict itself remains untracked. This differs from
the named standing-question verdict (T15), including first unanswered
and first-paint held values. This finite proof does not claim browser,
stock app, arbitrary held-source path or speculative/latest parity.

## Independent reference and historical RED

Pinned RX `fdbcad921c6bc1cae59cbebe9905eeabc480e88f` with Node24.24.0;
Blood0.0.25 source427981f4. The same checked declarations/actions feed
native generation; only inert reference text markup and synthetic host
hook are substituted. All reference scripts replay twice from fresh
Runtime instances. Four sets of reference rows:

- Minimal pair `pending? peek(data)` vs `peek(pending? data)` and a
  realistic quantity-based estimation badge, with separate no-probe
  source: 52 frames SHA-256
  `d0aad8cb1f6f9e553ee260f5a46d085de08b5aeda1198e72016e03216cf65b4b`.
  Composite true on unanswered first value, false immediately after first
  success or failure; outer named-verdict peek remains pending until
  independent Tick. Quote badge Calculating initially and during a
  dependency-held quantity change, Review on acceptance or quiet retry
  after failure (the separate Quote error remains visible). All11
  ordinary Quantity/Tick/Quote control rows equal the independent
  no-probe source. The badge is not a guarantee an errored quote is valid.
- Adversarial composite: 18 frames (SHA-256
  `1cc05c1b4ba3b4555c4f52c3492ecb9c58041730156a3a373311f9182a8e644a`).
  Multiple independently held questions, ordinary and sampled composite
  operands, error before peer answer, conditional probe branch switch,
  outer peek, nested named verdict, caught operand and derived owner.
- Quiet transfer / explicit rearm / separate no-probe rearm: 21 independent
  reference frames (SHA-256
  `2633bae8b88a9559b06ce0dfa72dacdfc19c695e5a5ec8c2550251f09b509f3b`)
  plus one separate native obsolete physical response. A quiet re-ask
  transferring an existing hold leaves composite true, named false. An
  outside composite verdict does not prevent explicit loading rearm.
- First-paint seed / separate no-probe seed: 10 independent reference
  frames (SHA-256
  `4a453dd9d2a1fe1d71bfdb6aabeeeac8cfcfc30e4613a644fc65db2e043cf18a`)
  plus two separate native obsolete physical responses. Initial seed7
  and derived14 available, both verdicts false; dependency-held first
  seed retains ordinary Q1/7/14 while composite and derived composite true,
  named false. Equal accepted7 clears the composite status; later ordinary
  answered hold named+composite true. All5 ordinary control frames equal
  independent no-probe reference.

Exact published baseline71323b3 and staged test-only identities:

- b9734bf: all52 actual complete, eight isolated probe row differences,
  zero direct controls; outer/no-probe exact. Raw
  `4c216d90326b7b6dd746e493e1323d51c146047f40bcba0ee056dfcf70bee62e`.
- dfb8d87: all18 actual complete, 14 probe frame differences, zero
  direct controls. Raw
  `faca93911b339eed3bf9bbe1aeb06317c287035e469c47d383d2b21b43b786f8`.
- 9ec09c2: all22 actual including obsolete response, seven probe row
  differences (six reference + stale extra), zero ordinary/named controls.
  Raw `76d5e1626f4b51ab42151fa2c608e6a17ed2264f4eee34eb58e14e66fd1a2e13`.
- 02d8893 (pre-product seed worktree): all12 actual incl two obsolete
  responses, three probe row differences, zero ordinary/named controls.
  Raw `06dd6dfa17b0632421d2559f1326c2e7cc113cca94eb12bdad81e0b107327428`.
  The first composite-lane product293a369 still had exactly two seed-held
  differences (one reference + stale extra) on seed test-only86e40cb,
  raw `e5052e2c5efa7bf5af8b22e8347cf6d657d4bbf4f3861d03d1dba45a18cc03bc`.

## Product rule and finite boundaries

Pinned source: RX `ref/src/runtime.ts:787–809` composite pending temporarily
collects `probeReads` even inside an unsubscribed peek (`readNode`, 700–735),
adds lanes to the enclosing tracker, and returns true for a PendingVal
or any collected pending/held node. R-9/10/11 distinguish the verdict
and lane from the named question's value and ordinary hold. Direct named,
member, index or latest probes follow the reference's `nodeOf` distinction.

Product293a369: a scoped composite probe accumulator records the result
and separate input kind for both ordinary tracked branch/value reads and
sampled signal-root lane reads. Preserve the existing enclosing lexical
availability, error and loading; the composite returns a boolean. Probe
edges invalidate on status, as well as actual input changes, but do not
join ordinary computation holds, recursively register an ordinary reader,
or adopt held forecast state. Existing question-input and observer
mechanisms distinguish this edge kind. Branch switch replaces (not unions)
its reachable probe edges. `peek(pending? data)` is still untracked and
uses the existing independent named verdict signal. Direct named probes
of nonstanding/derived/member values retain their preexisting separate
path; no comprehensive path-specific/guess/held-source probe model,
direct composite host-argument scheduling or all effect ordinal semantics
is established by these fixtures.

Product5b9dcea observes an additional fact needed for first-paint only:
the authoritative question's existing `change != 0` while its status
is first paint represents a real hold despite ordinary waiting=false.
Cache that fact for composite status alone, clear it on current accepted
answer or existing rearm release, and propagate it via ordinary memo
input observations. No change to request IDs, change counts, old/equal
reply selection, ordinary waiting, named verdict, hold/rearm selection or
publication. Actual seed test witnesses id2 Request.change=1 held=true,
state FIRST_PAINT2, seedHeld/derivedSeedHeld true, ordinary waiting false;
old id1 denied without tape/revision, equal7 accepts and clears both
observations with dataVersion0 unchanged. Both no-probe and direct
ordinary/named controls complete. Seeded streams remain refused separately.
Arbitrary multi-request joined held-value publication or source path
netting is outside this scope.

## Replay

With pinned Blood setup, each command compiles real native App/Loop/tape
and executes typed replies/controls, retaining actual request IDs/arguments,
old/equal authority and shell identity. Diagnostic graph edges distinguish
probe lanes from ordinary data reads and prove selected branch retirement,
absence of an edge in an outer peek, and derived/nested verdict owners.

    node --conditions=browser tests/native-composite-pending/check.mjs native
    node --conditions=browser tests/native-composite-pending/check-adversarial.mjs native
    node --conditions=browser tests/native-composite-pending/check-held.mjs native
    node --conditions=browser tests/native-composite-pending/check-seeded.mjs native
    node --conditions=browser tests/native-composite-pending/check.mjs mutant-initial
    node --conditions=browser tests/native-composite-pending/check.mjs mutant-edge
    node --conditions=browser tests/native-composite-pending/check-held.mjs mutant-reader
    node --conditions=browser tests/native-composite-pending/check-seeded.mjs mutant-seed-hold

Use `--source-only` for each checked/reference preflight. Historical baseline
modes/receipts use the exact pre-product test-only identities above; no
normal acceptance tolerance for historical mismatches. Compiled faults
must reach every actual checkpoint, not trap/fail to compile. Exact
mismatch JSON files are independently compared, including the fault that
wrongly makes a probe an outside ordinary holder during rearm (the
no-probe comparator stays correct). Final focused receipt hashes are in
the verification ledger; broader gate separate.
