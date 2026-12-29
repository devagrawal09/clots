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

# Independent fixed geometry and accessibility graph

The same UI baseline also checks 48 independent fixed/fill row/column cases
(direction, primary size, padding, gap and three alignments), plus 12
justification cases covering all six supported modes in both directions.
The expected sizes and positions are integer or exact half-point arithmetic,
independent of the actual layout algorithm. Actual geometry and hit queries
must agree, including gaps and out-of-bounds hits.

Separate nested scroll/Show traces in both Stock and OrderedIdentity receiver
modes check actual AX full graph and removal packet, explicit parent and
relative coordinates, roles/names/flags, offscreen logical rows, set positions,
focus, moved rows, disabled ancestor and hidden branch. A full graph must have
unique IDs, correct parent-before-child membership, finite bounds and valid
UTF-8 string slices. This does not prove screen-reader integration on an OS.

The pinned native release baseline passed 60 geometry cases and two graph
traces, all previous record checks, and existing random UI checks. Two
compiled native faults were caught at independent assertion sites:

- count instead of count-1 gaps: exact geometry assertion in geo_rect.
- AX absolute y instead of parent-relative y: exact graph_row geometry
  assertion on the nested logical list.

The fault runner targets only the tested assertion site, not a generic
crash or failed build. Other axes, flex min/max, complex clipping, natural
text and actual native surface rendering remain unverified.

## Native finite forest and retired generation

A real Records.apply trace mounts and removes generation 1, tries the
retired generation with a new key and owner, and requires rejection with
the previously valid prefix unchanged and stale Hole absent. The same
revision with generation 2 succeeds. A disposable compiled validation
mutation permits only same-generation reuse after retirement; the actual
Records accepted the old generation and resolved the old Hole to the
replacement owner, revision 3. The exact unsafe alias is detected without
crashing or traversing an arbitrarily malformed state.

An independent small forest model uses five fixed logical slots and order
vectors, not runtime pointers. It enumerates all 9³ candidate histories of
length three with explicit prerequisites. Native release passed 729 initial
publications, 115 complete valid histories, 614 histories stopped by a
reference precondition, and all 736 accepted action steps (repeated
prefixes included). Each accepted tape checks membership/generation,
exact sibling and parent links, rank, retired handles, fresh re-entry and
retained identity. Separate Show histories test park/repeated park/unpark,
hide from both modes, and fresh branch/leaf generation on remount. Parked
logical ownership and visible attachment are distinct.

These are bounded valid native histories and a separate malformed
generation witness. Arbitrary topology, unbounded generations, concurrent
events and output/OS behavior are not implied; the other structural
mutation targets remain uncovered.
