# Mixed sampled/ordinary graph availability

An ordinary graph equation observes the first unavailable operand in lexical
order (pending or failed), independently of its set of invalidating inputs.
`peek` samples availability but adds no input. Tracked operands may still
be collected eagerly, even if a preceding operand was unavailable. A catch
consumes the first error of its own scope, not pending; a later pending
operand cannot replace a caught earlier failure. This is a language/native
contract, not browser parity or held-write-back coverage.

The original independent 17-frame reference reproduced exactly
(SHA-256 `98acd3893b17859043e4d7b2a1c47fb0ad4db3af54fb821e6601d3f3fd700542`).
Direct A/B/Tick controls, caught both operand orders, sampled and fully
tracked uncaught expressions, both healthy orders, B recovery, no-Tick
B invalidation, and quiet A recovery while B held extend the independent
pinned RX `fdbcad921c6bc1cae59cbebe9905eeabc480e88f` reference to 44
checkpoints across eight arms (two clean replays SHA-256
`ef96fbf1d73934890add06041227eab7b07e5ae281b0283d35330558f1f68439`).

On base published 60a2fed, the exact test-only 4a0d80c compiled and reached
all 44 actual checkpoints. Eleven comparable frames disagreed: tracked
later pending masked caught earlier error, and unhandled later error
overtook earlier pending. The direct A/B/Tick controls and actual typed
request IDs were correct in these eleven. The no-Tick controls demonstrate
that B really does invalidate the memo, even when earlier sampled A was
pending or failed. Do not remove that B edge to solve the availability bug.
The actual sampled memo edges never included A in these observed runs.
Baseline raw SHA-256
`add36d7d6b65e1a16dea36c655d77b5cc1dc179c255ea9309c93d16f450e349c`.

One separately named out-of-scope ownership/publication discrepancy:
`caught-first-recover-a-then-b` / `LandedA` retains A-error in RX while B
held, but native accepts and visibly publishes A2 before B. The full
observed tuples are kept, and the frame is explicitly excluded from
lexical parity acceptance; it is not a passing frame. Both eventually
land B, publish A2/B3 and all five views equal 5. No held publication,
staging or write-back changes were made.

Product 43186bb captures the first lexical unavailability in ordinary
graph evaluation, restoring the enclosing scope after catch and consuming
only its local first failure. Ordinary tracked status changes invalidate
the memo even if its data version stays equal. `watch` observes the stored
result availability and still collects every ordinary input and waiting
flag. Untracked sampled reads capture status without adding an edge.
Speculative/latest evaluation remains a separate path; ordinary reads of
latest preserve the existing source availability contract. No general
composite/derived `pending?`, unsampled direct UI expression, speculative
availability or arbitrary interleaving proof is claimed.

- `native` actual candidate 43/43 comparable frames exact, one preserved
  separate diagnostic, SHA-256
  `ac953bd05aa547c45ee9b271e610bfe3df141c839c813f659416bbd9bf382040`.
- `mutant-order` restores tracked loading union and the old late-sampled
  guard; actual native all 44 checkpoints complete, exact historical 11
  comparable mismatches with request/data controls and sampled no-A edges.
  SHA-256 `065478e994c38f1d01336faf01f598da2a849605cd9e9143dcc70c427101e202`.
- `mutant-status` omits ordinary tracked availability invalidation only.
  Six exact wrong observed frames; particularly initial tracked A rejection
  keeps the data value version 0 yet fails to replace pending with A-error
  without a Tick. Healthy arms remain correct. SHA-256
  `dd8a90252f23df64f2a34c7239ed45acf9a66b59b072d1cfba5fb9ace7c4d9bc`.

The proof uses typed host IDs, actual accept and Loop/tape button events,
retained shell controls, observed availability/version and actual memo
edge diagnostics. No compile failure, timeout or generic trap counts as a
mutation witness. The independent reference is the frame oracle; the
historical mismatch files require exact known mutation behavior, not
allowed normal failure.

Source-only: `node --conditions=browser tests/native-sampled-left/check.mjs --source-only`.
With pinned Blood: `node --conditions=browser tests/native-sampled-left/check.mjs native`
(and `mutant-order`, `mutant-status`). Existing graph-peek / first-paint /
standing-status and broad gate verification are separate commands.

Adjacent actual gates: graph-peek all12/90 now exact, both original graph
mutation witnesses still exact, first-paint normal54, standing-question
normal42, typed stream-verdict11. Strict reader TS and exact Todo source
regeneration passed. Full125 gate (prior122 plus native, mutant-order,
mutant-status) is a separate check; no claim of full execution here.
