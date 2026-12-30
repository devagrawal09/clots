# Independent heap retaining-edge laws

Run `node tests/native-heap-edges/check.mjs` with pinned Blood setup.
The runner generates an ordinary RX App, appends a test driver in its
native namespace, and exercises the real private generated heap
allocator and collector. This is a kernel retaining-edge check, not
proof that the generated App enumerates all its roots.

Sixteen independently authored graph examples isolate direct committed,
draft, optimistic, observer, callback capture, memo read owner/seen/
failure, valid forecast value/failure/reads and question input owner/
value edges, plus a false/invalid forecast that must not retain.
Each has one intended child edge and an ordinary grandchild edge, with
an unreachable decoy. Only the expected root and reachability are
stipulated; after two rooted collections and one unrooted collection,
all four slots must be available for reuse exactly once. No alternate
strong reference is planted in unused Cell fields.

Native Blood 0.0.25 Linux release receipt: all 16 cases passed through
three collections. A separate release executable was built with exactly
the actual generated draft-edge mark omitted; it violated only case 1,
as required. Both executables and runner exit 0. The first attempted
build refused because the test fixture omitted nondefault Cell fields.
Explicitly initializing those unused fields to Missing corrected the
harness without changing the graph or expected reachability. No
production file was edited; the mutant is only in a temporary workspace
and is not the baseline.

The suite does not prove arbitrary heap histories, validity of every
reachable edge combination, graph cycles, application root enumeration,
callback lifetime, or allocator capacity. Existing finite generic graph
reachability tests and native async/model tests are complementary.
