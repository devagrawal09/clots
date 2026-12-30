# Native settled effect / keyed owner lifecycle proof

Contract from docs/engine.md Handlers and effects: a live owner applies a given
settled sample once; cleanup precedes its own reapply or occurs on disposal;
a retained keyed move is not disposal. Independent peers have **no required
global ordering**. The authored native fixture uses two separate numeric
journals A/B, not logs or an interleaved global order. Apply sample 0 appends 1,
apply sample 1 appends 2, cleanup appends 3. Values remain small exact integers.

Example independent expected trace:
- mount A and B: journals 1/1, owner lifetimes 1/1, local edits 0/0.
- edit A and move keyed rows: journals unchanged, both complete handles retained,
  A local edit remains 1, order B/A.
- change A while live: A becomes 132 (cleanup then reapply), B unchanged.
- hide A: A becomes 1323, owner absent, B retained.
- show A: A becomes 13232, new owner lifetime with local edits 0.
- If A changes while hidden instead, only re-entry applies current sample.
Same-value writes and edits do not reapply effects. Changing the peer only
changes its own journal, so any order between independent effect jobs is ignored.

The finite model tracks authored input values, visibility phase and row order,
numeric journals, local edits and owner mounts. It has one sample change per
row, one reversal, one hide/show cycle for A, one edit per lifetime, and
same-value self-loop actions. Disabled/missing owner targets are offered
illegal actions and must leave the projected observation unchanged.
max_states=4096, non-Proved baseline fails closed.

The actual generated App is stepped through public start/click/emit and real
Records.apply. The adapter drains due effect work up to 32 passes, reads actual
attached text and counts each true native generation-stamped handle replacement
at every applied tape. No manual effect scheduling, synthetic cleanup counter,
web reference, or OS timing. Each peer journal is observed independently.
The negative control removes the actual single cleanup-before-reapply guard
from generated effect execution; it must yield ConformDrift, not a crash,
compiler failure, or timeout. Source generation and unique mutation location
checked. Blood 0.0.25 Linux release receipt: model explored 120 states,
564 legal edges (model depth 8); 516 offered illegal edges were refused.
Actual generated native baseline returned `CONFORM Proved: 120 states,
564 checked edges, depth 7`. The separately compiled generated mutant
returned `CONFORM Violated: native-effect-lifetime change A conform.drift`
with one-step witness `change A`. The independently specified journal
after that step is 132 for A and 1 for B, with both owners retained;
the proof reports the mismatch and its witness, not the concrete
observed journal fields. Both executables and wrapper exit 0 because
the intentional mutation violation is required. No product code or
expected model changed; both releases built on the first attempt.

This is finite projected shortest-prefix conformance, not full concrete-heap
refinement. It does not assert paint, a cross-owner effect order, simultaneous
owner disposal+different-owner application within one turn, pending async
samples, unbounded effect loops, or general recursive component lifetimes.
