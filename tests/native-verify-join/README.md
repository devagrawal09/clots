# Native joined same-cell transaction contract

This is distinct from the independent-action proof: two suspended operations
perform positive functional writes on **one shared truth cell**. Read both
ordinary published state and authored latest truth in retained native text.

Model actions: start each action once, deliver either success or failure once
per actual request, arbitrary order, and one unrelated local increment. Both
host calls have the same method and different arguments. Every functional
delta is positive; this finite domain deliberately excludes net-zero open-hold
transactions. Stale duplicate delivery is offered as an illegal transition.
No model of worker timing; accept on the actual generated App.

Example contract trace (source authored above):
1. A starts (+1) → published 0, latest 1, waiting A.
2. B starts (+2) → published 0, latest 3, waiting A+B.
3. A succeeds (+10) → published 0, latest 13, waiting B.
4. Unrelated increment → unrelated 1, published 0, latest 13.
5. B succeeds (+20) → published=latest=33, both waits clear.
If B fails, its catch adds 60 instead, so both layers become 73.
If B finishes before A, the same additive outcomes apply; if A finishes before
B starts, its independent settled value is visible first.

The model describes functional draft composition and last-wait gating, not
runtime's union-find or queue implementation. Actual observations: request
IDs and real copied numeric args, accepted actions, attached Records Published,
Truth, Other numeric text. No hidden heap truth copied into the oracle.
verify.try_explore and try_conform fail closed on non-Proved baseline.
One exact generated publication guard is disabled to plant early publication;
the mutant must produce ConformDrift, never compile failure or timeout.

Bound: two launches, two replies, one unrelated turn. No overlapping same-ID
retries, dependent-memo joins, optimistic guesses, net-zero delta, removed
rows, multiple await statements, layout, OS thread or unbounded liveness.
Conformance replays each finite model edge from a shortest concrete prefix,
not an arbitrary concrete-heap refinement, and max_states=1024 is a hard
model cap.

Pinned Blood 0.0.25: model and actual generated native conformance Proved
40 states, 84 legal transitions, depth 5, and 80 offered refusal edges.
The real waiting-publication guard mutation produced ConformDrift at the
first Start A, as expected (publication while one wait remains); this
negative control is not specifically a union/join mutation. Both release
runs exit0. No product source changed.
