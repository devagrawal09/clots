# Verification contract and coverage

Clots is a native RX framework. Verify the language's intended semantics
and Clots' own public native behavior, not HTML or a browser's implementation.
Tests exercise the actual reader, generated Blood program, retained UI and
host adapter. A reference may be a mathematical model, the language
specification, an independent calculation or a deliberately small
executable oracle. Repeating production code in a second function is not
an independent oracle.

## Evidence levels

- **Finite exhaustive:** enumerate the declared finite input/state domain,
  no unvisited offered transitions, report states/edges/depth and limits.
  For a stateful protocol also check implementation conformance. A
  `verify.Spec.explore` result is about the model; `conform` checks a fresh
  replay of representative paths for legal and offered illegal edges.
  Use `refine` / `refine_out` when a sound concrete snapshot is available
  and multiple realizations of the same abstract state matter.
- **Sampled property:** deterministic tape trials, report accepted/rejected
  counts, seed, required reach sites, save shrunk failure tokens for replay.
  A cap or sampled verdict never constitutes an exhausted proof.
- **Native integration:** observe actual outputs at native event/commit
  boundaries, independently calculate what is required at each checkpoint.
  Do not infer delivery/ordering from timing or a lack of events.
- **Mutation:** make one exact, meaningful change to a temporary copy of
  the actual target and require the appropriate test to catch the expected
  violation. Build failure, wrong error, harness failure or incomplete run
  are not detection. Record equivalent/out-of-scope mutants separately.
- **Platform:** distinguish hostless native UI state from platform rendering,
  window events, operating-system accessibility/IME and real device tests.
  A headless pass cannot prove platform correctness.

Every new law should state its requirement independently of the current
algorithm, name the concrete system under test, include a positive control,
and report finite scope or sampling and unmeasured cases. Avoid abstracting
away the very detail being tested (request identity, owner generation,
particular error, visible field, retained row, output sequence).

The pinned Blood library provides `verify`'s exact exploration, conformance,
refinement, liveness with fairness, differential property testing, replay,
shrinking and mutation gates. `requires` and `ensures` are useful runtime
contracts but are not proofs of application behavior. Blood compiler
verification is not a substitute for Clots-specific semantics.

## Baseline and coverage obligations

Baseline: production tree `b661909f76d2d3ca79bfa57527d9d9b67edde17c`
(`d99ef925c636b45802a56a7ae5d852a20e0852c4`).
The existing `scripts/check-native.sh` contains ten entry points: strict
TypeScript, native admission, native controls, Todo, pending effects,
Tracker, UI, headless controls, mailbox, disk. These are useful existing
evidence, not a complete formal verification suite. In particular retained
versus rebuilt comparison can share a common bug in the layout engine.

| Domain | Concrete target | Required obligations | Existing evidence and remaining gap |
|---|---|---|---|
| Reader and typed admission | frontend/reader | lexical binding, import aliases, scoped type/identity, optional values, all admitted operations/refusals | Strict TS and native-element admission; no exhaustive operation inventory validation or broad semantic oracle |
| Code lowering | generator/engine/*.mjs | equivalent renames/actions/callbacks and composition, correct evaluation/short circuit, checked failure for unsupported expressions | Real fixture generation and integration; broad metamorphic and native expression checks missing |
| Value algebra and collections | values, numbers, text, expressions, Unicode | scalar vs identity equality, signed zero/NaN, UTF-16/index bounds, record spread, collection order/occurrence, projection and depth | Examples/native controls; independent typed properties and edge-domain coverage missing |
| Heap and caches | values, latest, runtime | reachability including all owner/continuation roots, no live slot reuse, memo read-set freshness and no excess recompute | Application scenarios; independent graph/capture laws and mutation checks missing |
| Transaction and async | changes, questions, latest, runtime | committed vs draft, atomic publish, valid dependency joins, independent progress, optimistic settlement, same-value holds, obsolete/repeated or wrong-method replies, loading/error isolation | Pending-effect/example/mailbox cases; bounded real SUT exploration and conformance needed |
| Lifetime and effects | owners, order, regions, effects | scoped keys, move/retain/removal/reentry, initialization at creation, cleanup exactly once, pending/changed input and owner disposal | Native controls and Tracker; exhaustive finite owner/effect interleavings and stale events missing |
| Retained records/tapes | ui/records* and contract/schema | validity/generation, one owner/attachment, list key identity, ordered tree, rejected tape atomicity | UI requests/fresh/recovery; invalid-prefix, stale generation and independent tree oracle missing |
| Layout | ui/layout* | constraints, finite dimensions, child bounds, rank/seek and clipping, order, overflow and extent | UI tests mostly rebuild differential; independent arithmetic/simple exact geometries, adversarial numeric domains missing |
| Input, editor, focus | ui/editor*, projection_input/tab/window, loop | accepted/rejected edits, selection and graphemes, focus/Tab, disabled and stale route, identity, no duplicate handler on repair | Controls include independent random text model; expand event authorization and multi-owner/repair cases |
| Accessibility, output | ui/output*, scene_frame, projection | ordered tree, explicit role/name/value/state, same identity on moves, layout and hit correspondence, recovery output | UI accessibility/output checks; independent semantic graph oracle and platform exercise missing |
| Native host bridge | generator/engine/hosts.mjs, mailbox, ui/app_window, native wake | typed codec and argument capture, exact request/reply association, at-most-once delivery, close/drain, wake and failures, no arena handles across worker | Real threaded mailbox, wake and shutdown probes; codec type matrix, lifecycle traces and concurrency model gaps |
| Persistent example host | examples/notes/host.blood | durable data, exact error semantics, no corruption or resurrected deleted notes, restart/recovery, version migration | Real disk generated-ABI test covers permissions, corrupt/damaged data, restart, serial writes and shutdown; failpoint/crash and additional schema cases missing |
| End-to-end native apps | examples/todo, tracker, window | whole pipeline from source to app event to committed drawing/accessibility, interaction/failure compositions | Todo and Tracker headless; real native surfaces and platform integration unmeasured |
| Tooling | scripts/*.mjs, setup, frontend pins | deterministic compilation, exact package pins, readiness/refusal, no stale build artifact reuse | Setup and build used by tests; reproducible negative and clean-workspace controls missing |

## Initial verification results

- Native standing questions (tests/native-verify): pinned Blood exact model
  and actual generated-app conformance Proved over 191 states, 598 legal
  edges, 1,530 offered refused edges, depth 6. Two compilable mutants,
  stale ticket and incorrect reply method, yield exact conformance failures.
  Scope is two independent methods and one refresh each; remaining
  transaction/action/owner combinations are not covered.
- Value occurrence and ordinary heap graph laws (tests/native-value-laws):
  finite execution of 14,641 sequence pairs and 4,096 graph/root sets passed;
  500 tape trials accepted. The actual duplicate-use guard omission was
  caught by both finite and sampled oracles. Heap graph fault detection,
  full root enumeration, other edge kinds and language operation semantics
  remain gaps. These finite direct executions and sampled checks do not
  imply a proof of all heap or list behavior.

- Compiler lexical binding (tests/compiler-contract): one complete shadowing
  alpha-rename preserved generated bytes; four specific refusals passed.
  Exact generated App/Records conformance Proved over 108 states and 891
  legal edges, depth 6, with 81 offered refused edges (derived from the
  model). A separate ten-step native Loop event trace matched. A compiled
  wrong-caller capture mutant was rejected with a one-step ConformDrift
  witness, and the independent event trace also disagreed. This is scoped
  to the bounded nested component/slot/callback fixture, not all lowering.

- Compiler operation inventory (tests/compiler-operations): 99 declared
  rows inspected by independent authored RX fixtures, all classified as
  expected (66 checked/generated, 21 named Clots refusals, 12 earlier RX
  unbound refusals). 30 additional controls exposed two bracket-index
  type differences and one annotated dynamic record read admission. Strict
  mode exited 1; the report is deliberately not a green native gate.
  The historical mixed native diagnostic retained the wrong-type record
  read and both bracket-index observations. The checked record unknown
  projection is now enforced by a separate 26-case actual source gate:
  13 precise admissions and 13 named/type refusals. Known keys, supported
  equality/key guards, and ordinary unknown display stay admitted; concrete
  use without narrowing is refused. Actual native record guard fixture passed 35 attached-text checks over
  five commits on Blood 0.0.25, including missing and mixed input kinds,
  and keeps known-key and supported-narrowed controls precise.
  The checked bracket policy is applied in the RX TypeScript projection
  only. A 36-case actual source gate (19 generation, 17 refusals)
  verifies potentially absent array/string bracket values, checked
  tuple literals, guards/defaults, typed consumers, and guarded nested
  writes. The previous unguarded Todo path now requires one checked
  index and an existence guard; its generated file is regenerated
  exactly. The actual guarded native Todo toggle/remove passed. The separate
  bracket guard fixture passed 40 attached-text checks over five
  commits, including shortening without an index change. The updated
  strict 129-case operation source census exits 0 (75 generated,
  21 named Clots refusals, 12 earlier RX refusals and 21 other reader
  refusals), with no type-difference or unexpected-admission rows.
  Do not treat the source census as execution of value laws.

- Same-method concurrent actions (tests/native-verify-actions): model and
  actual generated App/Records conformance Proved over 32 states, 64 legal
  transitions and 112 offered refusals, depth 5. Distinct captured arguments,
  independent held writes, both success/error catch paths and an unrelated
  update are in the finite domain. Actual wait-release deletion produced
  ConformDrift on the two-step start A / successful reply A trace. Same-cell
  joins, combined guesses, multi-await and removed owners remain unverified.

- Retained records/input authorization/row index (tests/ui/record_contract):
  native baseline 13 malformed valid-prefix transactions, nine forged
  event identities, and all 24 permutations of four integer heights with
  independent rank and seek arithmetic passed. Removing the real target key
  guard accepted a forged event; changing the half-open end to inclusive
  gave rank 1 where rank 2 is required. Both mutants compiled and were
  caught with exact witnesses. Existing randomized UI trials also passed;
  structural fault mutation and broader graph/layout domains remain gaps.

- Same-cell joined transaction (tests/native-verify-join): finite model and
  actual generated App/Records conformance Proved over 40 states, 84 legal
  and 80 offered refused transitions, depth 5. Positive functional deltas
  compose into latest truth, while ordinary publication waits for the final
  joined reply and unrelated independent state progresses. A compiled
  premature-publication mutation failed at Start A. The mutation is a wait
  guard fault, not a join-specific fault; dependent-memo and net-zero,
  optimistic and multi-await cases remain unverified.

- Independent geometry/AX graph (tests/ui/geometry_contract): pinned native
  baseline 60 fixed/fill and justify layout cases and two native receiver
  graph traces passed, with actual hit and parent-relative bounds checks.
  Actual count-vs-count-minus-one gap and AX absolute-vs-relative-y
  mutations compiled and were caught by the exact independent assertions.
  Complex layout geometry and real platform surfaces remain open.

- Public CLI/source generation (tests/tooling-contract): two actual runs
  agree. One multi-file app generates byte-identically on repeat and after
  path relocation and reversed creation order; a changed imported source
  changes generated bytes. Exact installed RX/direct package pins checked,
  five CLI refusals preserve existing files and absent failed-output
  state. Native binary reproducibility and new setup fault behavior are
  separate unmeasured contracts.

- Actual admitted operation value semantics (tests/compiler-values):
  107 independent expected screen rows include all 66 admitted operation
  families, with two concrete input vectors and a return to the first.
  Pinned native releases matched 321/321. The separately compiled checked
  findLast-to-find source substitution disagreed on exactly the intended
  row in all three phases (2 rather than 3). This is a finite value trace,
  not exhaustive value domains or proof of effectful callback order,
  native row lifetime or memo invalidation.

Combined checkpoint: the fetched main commit
91a963eddcb0ee1520ac7092900420106e1c7a65 (tree
30631c975da29811ce526087bc85dd49ffd9d519) ran the whole 16-command
native gate with exit 0. It included all ten compiled mutation witnesses,
247 direct controls with zero wrong, the old randomized UI suites and all
four bounded transition/conformance baselines. Ten real-font/window
macOS-only controls were explicitly skipped in the Linux hostless run.
CLI source verification added after that checkpoint passed separately
twice; the operation value suite then passed separately. Broader native
platform behavior, the unresolved strict type-surface questions, and
unmeasured obligations are not covered by this green checkpoint.

- Actual-read memo invalidation (tests/native-verify-memo): finite model
  and actual generated unkeyed record-producing memo/retained Records
  conformance Proved 189 states, 828 legal and 306 offered refused
  transitions; model depth 9, conform representative depth 8. Inactive
  dependency or same-value writes retain generation-stamped owner and its
  local edit; active input changes and branch switches update the result
  and replace the relevant owner. Two real compiled memo validation faults
  were caught: suppressing required invalidation (increment active left)
  and recomputing despite clean actual reads (increment inactive right).
  This is the bounded single branch-selecting memo contract; broader
  dependency graphs, async and hidden alternate histories remain open.

- Generated host ABI (tests/native-host-abi): actual typed nested record,
  array and optional arguments/results, original declaration through alias,
  detached owned argument capture, correct/refused request IDs/methods and
  actual serial worker drain were exercised. The independently compiled
  generated string-encoder mutation reached a positive worker drain and
  then the exact rendered reply mismatch. No external service, browser or
  parallel-worker proof; broader type and boundary combination coverage
  remains open.

- Feature admission (tests/compiler-admission): 45 actual pinned RX
  checker and Clots source-generation cases; 12 supported cases generated,
  29 upstream-accepted cases refused by Clots with the stated diagnostic,
  four already refused upstream, zero unexpected. Source admission only;
  a generated positive is not yet native behavioral proof. Some related
  context operations cannot be independently isolated after earlier
  unsupported declarations. The separate strict type-surface diagnostics
  are not reclassified by this suite.

- Real persistence model (tests/native-disk): independent 64 ordered
  operation pairs in a fixed lifecycle spine across same-process and
  restart-every-step schedules, 1,664 actual typed operation receipts and
  128 terminal restart reads. 24 malformed stored schema cases, exact
  retained bytes, and valid counter exhaustion/last-safe-ID controls passed.
  The compiled actual save-clock omission successfully persisted edits
  and restarted but returned revision 11 rather than 12; the independent
  comparator caught that exact mismatch. No concurrent writer, OS crash
  durability or arbitrary sequence proof.

- Retired generation and finite ownership forest (tests/ui):
  actual native Records accepted all 736 valid tape steps across 729
  length-three candidates (115 complete, 614 reference-precondition
  stopped) in a five-logical-slot independent ordered forest. Separate
  parked Show histories distinguish logical ownership and physical
  visibility, then require recursive retirement and fresh generations.
  The compiled same-retired-generation validation mutation produced the
  exact stale Hole alias to the replacement new owner at revision 3;
  baseline rejects and then accepts correct next generation. No arbitrary
  topology or unbounded history proof.

- Native editor/input (tests/controls/contracts): independent literal
  grapheme byte-selection and undo/redo cases, reverse selection, eight
  captured pointer histories across native publications, and two parked
  editor lifetime cases. Actual release controls passed 584 checks with
  zero wrong, ten explicit platform skips. The actual compiled
  undo-direction mutation disagreed exactly twice (single/multi-line,
  actual 1:13 versus required 13:1) in the isolated 302-check literal
  suite. OS IME/font/focus and full Unicode domains remain open.

The companion [verification-obligations.tsv](verification-obligations.tsv) lists 77 initial independently reviewable obligations. It is a working inventory, not an exhaustive claim about the required semantics; amend it when new contracts or gaps are discovered. Existing examples and proof scopes are separated, and mutation evidence is attributed to the exact target.

This is an obligation ledger, not a file/tick coverage percentage. Each domain
must eventually have checked actual-system evidence for its high-risk rules,
independent expected outputs, and adversarial tests with witnessed failure
detection. Maintain per-obligation statuses: not tested, existing example,
sampled, finite exhaustive, conformance, witnessed mutation, failing
counterexample, or explicitly excluded. Mark underlying platform boundaries
and unresolved requirements separately. Passing all listed current tests
does not make a domain complete.

## Learning from Blood and Anomaly

Read the pinned [Blood verify documentation](https://github.com/anomalyco/blood/blob/427981f4d5a53da52eaa1f70b75170bd23c2de46/pkg/verify/README.md),
its [ownership property tests](https://github.com/anomalyco/blood/blob/427981f4d5a53da52eaa1f70b75170bd23c2de46/compiler/prove/own_prop_tests.blood),
and [rate-limiter model and implementation tests](https://github.com/anomalyco/blood/blob/427981f4d5a53da52eaa1f70b75170bd23c2de46/pkg/ratelimit/model_tests.blood).
The ownership tests use independent canonical/path-set references and bias
choices around structural boundaries. The rate-limiter test compares two
actual implementations with the independent model at each observed state.
The library's mutation gates fail closed on inconclusive results.
Public [Tear PBT specification](https://github.com/anomalyco/tear/blob/dev/pbt/spec/SPEC.md)
adds the notion of stable failure/replay identities, reach coverage and
shrinking. [Rune state machine](https://github.com/anomalyco/rune/blob/dev/crates/rune-core/src/machine.rs)
illustrates fencing stale effects with explicit states and request identity.
The latter is an architecture pattern, not evidence of a formal proof.

## Verification-first implementation checkpoint

The unchanged product baseline at commit `d855978f6b1b72c51f373e186776c400cc3aad27`
(tree `7b6d26623d161e684960a4ad6d7dff4f3c92a20c`) passed all 41 native gate
commands in one run (Blood 0.0.25, pinned RX, Node 24.24.0, Linux). The
ordered receipt SHA-256 was
`97ef629fb346db039fb9081889abe3012628df35b5f7e797ddf37414643a02f0`.
This is a bounded verification milestone across the ledger's 14 domains,
not a proof of all programs. The ten Mac-only controls and conditional
native-window/compositor/IME behavior remain outside the Linux hostless
evidence. The unchecked indexing and unknown-value diagnostic remains an
open type-policy issue with native witnesses.

Subsequent implementation should establish the intended rule and a
failing witness first, then change one general path and run the
relevant actual native checks and the combined gate. Keep previous
diagnostics and mutation evidence distinct from successful baselines.

## Native standing-stream and OpenCode regression extension

The previous exact published main `a6024fc2231dc9a70b9c6e0c457ebe984ef57605`
(tree `5a8ccc149579c184de0a37b5fd043f134dcc065d`) passed the 48-command
native gate. The additional standing-stream checks extend that inventory:
these are focused results before the combined regression, not a claim
that the enlarged gate has already passed.

- Standing stream source admission uses the actual pinned RX checker and
  generator: typed scalar/record/alias stream and ordinary Promise controls,
  and nine named unsupported context/shape cases. The actual generated App
  release proof (cc9f198) passed 36 ordered native Records checkpoints:
  first and later data, ordinary command and local edit, key/retry,
  clean and empty End, failure and recovery, owner removal/reentry,
  old/wrong method/sequence rejection. Removing the exact sequence check
  yields a concrete accepted duplicate (Data:99:bad and extra journal
  entry), not a compile failure or timeout. It is not an exhaustive model
  of stream/transaction interleavings.
- The actual generated bounded worker (483ec63) passed baseline and
  combined-input shutdown plus both exact compiled mutants. It witnesses
  two independent producer lanes: a completed peer retains its item and
  terminal until publication, ordinary Host reply commits while the feed
  queue is full, replaced stream authority retires before fresh B, typed
  End/Failure, and all real inputs close before shutdown waits. The
  premature done-reap mutant loses the authoritative queued item/terminal;
  omitting the combined ordinary input close leaves it open while all
  stream inputs are closed (safe cleanup follows). One shared five-second
  deadline is checked in source. Capacity saturation, stubborn worker
  timeout, larger independent delivery schedules and actual OS WindowWake
  remain unmeasured. No timing-only absence was taken as success.
- The public stream CLI source gate checks the local and network
  specialization, exact ordinary Todo source, explicit manifest and caller
  flag, named malformed/unknown/duplicate/ordinary-network refusals, and
  refusal without creating an output directory or needing Blood. Generated
  signatures and wrong-sink refusal are checked separately. These source
  results are distinct from a native public command build.
- The native OpenCode 2.7 synthetic loopback application passed the
  independent reducer trace (20 states, 19 transitions) and three native
  replays: main 29 checkpoints/43 requests/4 POSTs, lost ACK 6
  checkpoints/10 requests/one persisted POST, malformed event 2
  checkpoints/3 requests/no POST. The runner uses the actual generated
  App, native retained Records, network-enabled ordinary worker and
  independent real typed producer. Positive checkpoints include stale
  session snapshot exclusion, draft preservation, assistant partial text
  with command ACK held, repeated event ID and canonical full text, tool
  IDs/types, explicit permission allow-once/reject, stop, uncertain
  command reconciliation, and reconnect with the ambiguous delta omitted
  until durable full text. Actual old-stream output queued before fresh
  reconnect is witnessed and the retired sentinel is absent in inspected
  committed tapes. The independent wire fake rejects a wrong permission
  decision and verifies lost command acknowledgment with one persisted
  POST. That fake negative is not a production-code mutation. No real
  user's OpenCode server, model service, credentials, TLS, pagination,
  arbitrary network events, platform compositor or screen reader were
  tested in those original replays. Explicit older history has a separate
  later focused gate below. No general exactly-once/replay claim is made.

Actual public command smoke on combined `cd3e6a6374d4f9fad105af8c9e3f18e42d220f8e`
(tree `1623bc299511ca026dd876691ccc23f9c073499c`) built the local-stream
and explicit network OpenCode applications separately. Both actual
binaries returned `check --help` with exit 0, exercising startup and
combined drain without opening a window. The generated entry and package
capabilities were checked in each mode. A separate preceding local public
build succeeded but its `check settle tree` exited 1: "built without
Wayland/XCB/xkbcommon headers; native window host unavailable" and
"could not open offscreen surface". That is recorded as a platform limit,
not a passed rendered-window test. The retained Records and loopback
replay evidence is distinct; no claim about Linux OS window, compositor
or real user server.

The 14 additional registered commands bring the total to 62. They run
source, native baselines and actual compiled mutants separately, including
startup/combined shutdown, independent loopback application and both
actual public builds/no-window startup checks. A terminal exit of every
command is required for a new combined-gate checkpoint.

### OpenCode scoped uncertainty

The independent scope/alias negative baseline was actual native red. After
the first correction passed the initial session-isolation issue, an old ACK
intermittently cleared the original draft during origin change. The explicit
post-header/first-item gate made it deterministic: old request consumed
while new stream had not yielded, then new item release and fresh O2/B
history showed empty Prompt instead of the original draft. In the inverse
order the first new item was accepted while the old ACK was still pending,
and the complete trace passed. The app's latest requested authority guard
passes both 23-checkpoint orders, with exactly 3+2 intended POSTs, four
actual open/closed SSE connections per run, no unsolicited resend and
original drafts retained through scoped user acknowledgment. The
independent canonical alias control and earlier four native loopback modes
also passed. This is bounded synthetic loopback and attached native records,
not arbitrary interleavings, a real OpenCode service or OS window.

## Seeded native list operations (focused native)

On the exact published OpenCode base `98e1894a3e82058db425d0ba3e2c472e02363d97`
(tree `c6f02dfe26eec0bc3d7051e4a65abf57b562edf5`), the typed Invoice
fixture initially refused nine actual calls to seeded list.reduce and
one-level list.flatMap. After admitting those two operations, the
unchanged checked type policy and both strict operation censuses passed:
75 to 77 generated out of 129, 21 to 19 named Clots refusals, 12 earlier
RX and 21 other reader refusals unchanged. The other 127 rows retain
their exact selected checked types, diagnostics, generated source hashes
and expression lowerings. An unseeded fold, wrong seed type and unrelated
concat still refuse. The actual whole Invoice source and compact fold
source generate, and the exact accumulator assignment occurs once.

Focused native release proof on exact `9ec1bec342a56d37d6e53910b268d91dcd87639e`
(tree `1a26466b6831dd0d9e6060043418c46f6d12c010`) passed the real
Invoice Loop/Records workflow across nine ordered states, including
scalar and record seeded folds, callback index and collection, scalar/
list/mixed/nested flatMap, independent empty seed updates, a prior-draft
two-write fee collapse, controlled field search/clear, reverse and add.
Raw receipt SHA-256
`15961640c86ea97d99fe1a6cdefb321cf32732c2b1c0e0006ee63569fb8fb539`.
The compact independent baseline observed Fold423/523/5/6 and correctly
ordered flatMap. Omitting exactly the ordinary accumulator assignment
in actual generated source produced Fold4 instead of Fold423 while the
flatMap control remained correct. Both release builds and the exact
mutation witness passed; paired receipt SHA-256
`d80a497a29e5a4d19e3ecab37221ea3076c4ac7db35fa1ff26a4a45b6d3c7997`.
This is bounded focused native verification, not arbitrary overloads,
effectful callbacks, full value/transaction domains or platform window
evidence. This is the focused native evidence; the full combined regression
remains pending.

### Native Notebook example

Actual direct native Notes workflow uses the existing generated App,
Loop, routed editor and typed storage host in isolated temporary homes.
The held save captures the original title/body; while held the newer
edit survives selection away and back, the first accepted save persists
only its captured text, and the later explicit save persists the newer
draft. Pin/create/delete/cancel/save failure, retry, process reopen and
separate corrupt-load retry all passed with final exact bytes and counters.
The ordinary public build and no-window `check --help` startup passed;
this does not measure OS surface, crash safety or arbitrary concurrent
writes.

The combined gate retains the original 62 commands, adds two
OpenCode scope commands, three native collection terminals and two
Notes workflow/public startup terminals and one pending-origin
terminal (70 total).

### OpenCode pending origin authority

Actual send/control arms gate the new SSE after headers and before the
first semantic item. Baseline 0f79ddc reached seven checkpoints per arm:
old command controls were enabled/routed and explicit origin labels absent;
the protocol still observed zero old-origin or premature new-origin POSTs.
Fixed e86c400 passes both 7/7, with explicit committed versus requested
origin, retained history/draft, disabled/not-routed old commands, and
fresh explicit new prompt after release. Each arm sees six old requests
(zero POST) and seven new requests (one POST), both sockets closed.
This demonstrates the interaction and display authority correction, not
an earlier actual wrong dispatch or exhaustive scheduling proof. One
independent command extends the focused OpenCode regression inventory
from 64 to 65. The combined gate remains a separate milestone.


Embedded UI discovery timeout (test infrastructure only): two earlier
runs of the actual Blood package listing, before any test execution,
timed out at the 90-second child-process limit (ETIMEDOUT; raw SHA-256
`34b47159dc6b9296ad04fbeb9198abd2ca1e2e4916b6940e3689b288a522015e` and
`c492d041325f0a94113c8471c320d3f0ff774e605e9405fc3d2b9a9fc97c45f4`).
The isolated retry used a 300-second listing bound and actually listed
19, then executed all 19 native release tests with 19 passing
(raw SHA-256
`7497622dbfba7c9e1b855d039df396097ca671c274b5463d25c232ad28742d3e`).
Only listing's outer process bound is changed to that observed working
value. The release invocation, per-test timeout, assertions, test
selection and release execution bound are unchanged. Listing alone
does not count as execution.

## Explicit keyed backed-row owner correction (focused native)

The Kanban application exposed a real same-parent state loss before any
app workaround: keyed filter/sort returns actual source-backed records;
a spread replacement under the same key changed both row instances and
discarded the expanded row state despite correct order and selection.
The independent native baseline 6127ab7 demonstrated replaced A/B
owners and lost A expansion, including duplicate-key replacement; key
change and cross-parent fresh-owner controls passed. Raw SHA-256
`3398c4f42edcff872043af1c030ed26b8821eb39e4ca485f8531444646f42c84`.
The minimal fix separates captured logical key and current record input
from source record identity, retaining the same owner within the explicit
keyed declaration. It stages backed input before standing questions and
uses the same one-to-one matcher for prepared and published rows.

On 8e39565 (tree 0bef29d0), the actual six independent cases passed:
same-parent replacement/reorder, new key, cross-parent, duplicate
occurrences, scalar identity and positional missing-record keys.
The unchanged old source alias retained its old title/rank; the retained
child memo and callback consumed the current backed record.
Raw SHA-256
`73342596e7654e66f3d6d73e83e65e5811d8bf4aa3aa0abda9ceaf006a6af4de`.

The independent standing-question red 03db644 showed only pending A
id2 while Title B already appeared beside Answer10 and Expanded.
Raw SHA-256
`c42a045b1b2d1b47477e2361dabf2cbd9c8f3e809d35924d64cc81bbbc9c198e`.
The actual fixed 8e39565 proof immediately launches B id3, retains Title
A/Answer10/Expanded owner1 during the held interval, drains stale A99
without accepting and publishes B20 in the same logical owner.
Raw SHA-256
`e507ab75291a0838768d6d234e23aed9d82383a6c04a384e9d431785071580b8`.
Two exact generated mutants each compile and reproduce their specific
semantic witness: old reference matcher loses A's expansion/owner;
omitted pre-reconsider stage misses B and publishes mixed old answer.
Both expected-failure harnesses exit 0 only on their recorded failure
(not arbitrary traps, timeout or compile error). Raw SHA-256
`fb776ca546b4eff7920721ec01d3995585c32afebc9654797b2ec88744ecaaee`.
The separate actual prepared string-key row proof passes a held
creation, same-key replacement and unrelated seed/pulse commits and
normal render/collection cycles before reveal; current Second title
and original Birth1 preserved beside Seed2, current action works.
Raw SHA-256
`d65f13940ea9c6a013a693c46755fa987afc9c6fdc40dc47292c6526b078a178`.

The original complete Kanban example (19810a8) passes without a special
case: exact two-column order, row expansion and selected editor,
actual Tab/Enter, native geometry-derived pointer presses, cross-parent
new lifetime and stale captured activation rejection. Numeric owner
slots may recycle; a returned row had full instance 2:2 versus original
2:1, with a fresh Handle and reset expansion. The final oracle checks
generation-bearing identity and old activation refusal, not an
ever-growing owner number. The original app source is unchanged.
Complete native receipt SHA-256
`116f63431acc72a3ea36369247a7a98e3244483ce9a14541c0dce7f6915aeb52`.
An actual public isolated build and binary `check --help` passed, one-time
receipt
`475b5e70349e5667d5f826c2209205f1a180bfabc3f3cc1a202b67a8082a965d`.
The six named unsupported authored pointer/drag/shortcut/positional
inputs remain refused; cross-target release is an ordinary click
negative, not a drag implementation. No OS window or paint claim.

All of these are bounded actual native histories, not an exhaustive
projection/heap/effect proof. Explicit checked declaration matching
does not infer a key through arbitrary alias, map or nested expressions;
standing question pre-staging uses actual backed records, not arbitrary
unbacked speculative projections. Arbitrary held interleavings,
additional capture histories and in-place key mutation are unmeasured.
The original 70 commands are unchanged; six focused commands are added
for the combined candidate (76 total). Full native regression on the
combined candidate remains pending.


The independently published Settings fixture (7fa429f8, tree 1c0350ae)
adds one actual native command after the 76-command keyed candidate,
for a combined 77 commands. Its actual proof passes invalid edit,
trimmed save and discard, Tab/Shift-Tab/Enter/Space, disabled focus
repair, inline restore cancel/confirm and delayed retired-control
refusal. A test-only string interpolation correction resolved the
first compile refusal; no production edit or weakened expected
state. Native receipt SHA-256
`399c21f081eb54eee3ebe82accd04c27cef076303429203842d563181b1313e3`;
one-time public build/no-window help
`72011d31a43e53829be7a0f19dfe2b724349819961d0b7413d0b334b61bba1a2`.
This is inline authored native controls, not a modal, focus trap,
OS window or persistence proof. Full combined 77 regression pending.

## Dedicated native drag and Kanban (focused native)

The test-first checked source 98f624e names both previously unsupported
dedicated leaves. The implemented contract uses checked exact string
payload and an explicit target callback, never a general pointer
event or keyboard activation. Actual compiled release tests on
311e9f5 (tree 2b149cfb) pass all eight independent arms on first run:
ordinary single release, retained reorder, cancellation, target
replacement, clipped geometry, stale authority, malformed payload tape,
and explicit overlapping/inherited-disabled native hit controls.
Raw SHA-256
`a1165d3b75fd676ca79ff425342da3f146a5c3b0da81eb017005d1c6274978e0`.
The existing UI targeted regressions also passed. Exact UTF-16,
including empty/unmatched surrogate, is independent of visible name.
Tests re-stamp actual retired events only to stress generation checks;
they do not prove rejection of a fabricated all-matching current
authority or cryptographic gesture authentication.

The existing Kanban check now also exercises an authored card-ID
drag: native Down/Move no model change; one release reorders two keyed
same-parent rows and retains expansion/owners. Cross-column append
gives a new generation-bearing owner, resets only local expansion,
retains selected root data and unaffected peer handles. Repeated
release and release on an ordinary button do not act. Existing
keyboard and click sequence, plus a subsequent native Enter move,
remain valid. Actual b78f856 native pass, raw SHA-256
`2d41ef8ca0fa09ca5f803b6ead48be32b508042cf227639c4043370b0cd451ad`.

The existing 77 gate commands are preserved (Kanban's existing command
now runs the additional actual workflow). Two commands are appended,
drag all and the compiled consume-on-release fault, for 79 total.
The exact compiled consume-on-release fault emits one actual second Drop
after the first exact A payload, then the unchanged count oracle traps101
and the mutation runner exits0; raw SHA-256
`2289af8727e9c4b5e20ea598f415636d90f4e55928854629c30009ceba2a0e4c`.
The final b78f856 eight-arm rerun, isolated actual public Kanban build
and binary `check --help` all exit0 (one-time raw SHA-256
`c644de3e3212470619c5870a68eac903e6ce30ec3e6ee04e6fc594386fae4bea`).
Full combined regression requires its own terminal receipt. No general OS drag, arbitrary payload or
paint/real window claim.

## Native packaged static images (focused native)

The source-only test-first Gallery named the unsupported element before
implementation. The admitted hostless leaf takes a typed asset key,
explicit native Image label and numeric dimensions. The static local
manifest validates bounded trusted stable build files, and the public
build runs the actual pinned Blood decoder before success.

An independent receiver records actual uploaded opaque RGBA bytes and
ImageInst identity/rectangle/UV/inline-or-indexed inherited clip at the
native present ABI; actual retained AX packets and keyboard input come
from the generated App and native Loop, not that receiver. Original
three workflow/cold upload recovery/decoder arms pass; two compiled
faults detect actual wrong image texture and wrong contain geometry.
The corrected final focused run (730fb42/tree cc7c6dc3) still passes
all three, both exact mutants, seven dimensions and release: five
commands total. Raw SHA-256
`5663135a681f370e70d53062bf53fa4cd1566d4c811f38eeeba29e3a72053399`.

The prior actual supplemental red 7e5e947 showed four negative/overflow
dimension inputs silently giving valid wrong image sizes, and two zero
inputs rejecting an authored tape, desynchronizing App revision2 and
Records1. Direct malformed Tape remained atomic. Release left ready
true with a released texture ID in the retained buffer; subsequent
refresh actually produced a new ID, so stale host presentation was
not observed. Raw SHA-256
`8c3e91f76bb22c7b2836d2f905c6a46308075baedec03fb3480390f116522b5e`.
The unchanged independent fixed oracle verifies explicit unavailable
state and no cold upload for each of the six inputs, normal valid
recovery, direct invalid-tape atomic control, released frame not-ready
and actual recovery with live fresh resources on same/other synthetic
host.

The public native command originally failed compile-only at a
use-after-move defer in the native window event loop (raw
`5c2729d4d75a033cb1814c68c483f2c962b7d1156ca86c1813d02ff1f9277b0c`).
On 18c7aa/tree 0ad6c077 the wrapper ownership correction only changes
the real window loop. Actual public valid compiled build/help both exit0;
bad separately compiled asset fails with named pinned decoder error
and no binary remains. Raw SHA-256
`02db44249035059b31f9ecbdee9e839876ab911190dbab45b7a8addbc3e7da99`.
The recurring wrapper replays the same independent operations and
exact malformed bytes; the actual combined 86-command regression below
also passed it. No window is opened for the public test.

The 79 previous gate commands are preserved, seven appended (source,
five actual native/compiled fault commands, public valid/malformed
build wrapper) for 86 total. These are bounded native ABI/retained
state observations, not physical rendering, GPU pixel/alpha result,
arbitrary clipping-scene, OS accessibility or external media proof.
No general resource security guarantee against concurrent mutation of
build files. Actual full 86-command regression on 6e00025/tree
`a154fe96c951fa0c5ac78a9c0e4375aebc9623b0` completed with
`FULL_NATIVE_EXIT=0` and `TRACKED_DIFF_EXIT=0`, raw SHA-256
`6affed81405aca31b4ec1bebfecd003ec1427d656309eba21fc34edea2b21c74`.
The published main cd45ce81 has that exact tree.

## Explicit native modal scope (focused native)

The initial source test refused dialog/stack by name. The checked native
slice now accepts one directly conditional dialog in a sole full-size
root stack with explicit label and Escape callback. Malformed/orphan,
nested/parallel dialog, nonliteral/general stack style and generic
overlay controls remain named refusals; ordinary inline Settings remains
the original validated workflow. The native source check additionally
rejects any generated anonymous root Presentation on the authored Dialog:
its panel and other descendants retain their own styles.

The historical raw geometry-only proof observed physically blocked
background picking but valid current-record direct activation. That
primitive remains deliberately geometry-only and does not set the explicit
modal marker (raw SHA-256
`3f5a9f63e50b4d3d35d281f336578e991e259bb0c98a6eae12e5a1e9c1087396`).
The initial actual authored backdrop red exposed a 440×160 modal instead
of the available 440×560 viewport and panel at (0,0) (raw
`2b42c2f50fbb3049fafbd357b079ead82a38b7a6ac0aae136102a70d68012603`).
The separate Catalog red exposed lost retained modal authority on an empty
accepted tape with a changed template marker (raw
`d85021e76db3c77a96040679ec9d16ac5ddc0e7820fe0bd13d746eeeeab3dcd4`).

Actual corrected edf2937/tree 7b780307 all five authored cases pass:
full 440×560 backdrop and centered panel (120,200,200,160), physical
backdrop no action, active AX scope, wheel isolation, ordinary grip and
drag cancellation, Tab/Shift-Tab/Escape, stale routes and exact opener
restoration, independent removed/recreated opener controls. Raw:
`21ac1ae6b52632469467d8dc6ca958919806fbddc856b2e3f9068fb952fef45c`.
Catalog disagreement raw `2f1a7eb86628e84100f1bc4dddfdc65dc579ec23cd7d05317f5d69148021be5a`;
scope baseline `3933dae045a413807332c1a433cdc8dcc22931576b7a715e3f23e0487da09c3d`;
exact compiled omission of modal binding guard produces current background
admitted/synthesized true and actual assertion trap101, runner0, raw
`1a6c2756150a223d7f45157d5b05de0d90b61977fd235420b702a452200bdd1e`.
Invalid parallel and parked tapes preserve valid prefix state and recover.
No claim that arbitrary low-level geometric blocking is modal or that
all-current-capability fabricated events are cryptographically authenticated.

Actual 614849d/tree 8b1f74bb has two additional native composition arms:
late choice and interrupted composition. Both preserve accepted model,
retained local/visible/AX field value, and emit zero stale edit; native
baseline raw `c27162b131789210e2e7796ac2b0cf4cbbd86a9103e801f2b87436ed99b97a43`.
Actual compiled omission of the two scope-cancel calls yields one emitted
but rejected stale edit in each arm and wrong retained local/display/AX
suffix despite unchanged model, exact independent trap101s and mutation
runner0, raw `a071f9e0a29efb378a41be1374faffbf704f090c532c378333d40ed071bc5380`.
This is native retained event/field/AX behavior, not platform compositor or
OS keyboard/IME validation. Arbitrary nested scopes, arbitrary simultaneous
ownership, physical window presentation and OS accessibility are unmeasured.

The previous 86 command lines are retained; six new commands are appended
for 92 total. The grouped authored command includes existing source checks
and independent raw geometry-only characterization. The original separate
commands remain callable. No standalone combined 92-entry receipt is claimed;
the next combined gate also includes the four launch-auth commands below.

## OpenCode scoped launch authentication and typed worker context (focused native)

The public authored adapter previously did not read launch credentials.
The independent native two-receiver test-only baseline demonstrates eight
of ten intended auth cases failing: correct credentials yield two 401s
with no Authorization, invalid/partial origin config still dispatched,
and no scoped-header proof existed. Old all-absent unauthenticated fixture
and missing credential challenge are positive controls. Raw SHA-256
`a025d1d5f4dce278b6f74de8fcf1241dbdb5684133c07faabb8dbe41b5ebcaf0`.
The initial Env.Snapshot implementation failed compilation (non-entry
service wiring), raw
`3d519baabefcc6afec6ba207b3076f70f5509964b2abecc6d5de4edcc5748cb9`.
The correction uses immutable owned HostLaunch captured by generated
entry before spawning, copied into native worker owners, not an Env
capability or RX call argument. Ordinary non-stream constructor/signatures
are unchanged; generic local streams explicitly provide an empty launch
type. Independently generated Settings, Kanban, Notes and Gallery sources
remain byte-identical in source comparison.

Actual native fixed 6770879 ten/ten (raw
`de944a27f2fec9dbaa06cc354661423fdfd3a28ba88a0e2f3bc4a288aa9bd8c4`):
two success modes (eight GETs each, appropriate matching or absent
header, actual stream open across finite work and closed on shutdown);
missing/wrong credentials two 401s each with distinct absent/present
header and terminal disconnected/no ready authority; five partial/empty/
malformed/cross-origin configurations returned before either receiver
dispatch; two authorized 302s at first origin and zero at second.
No real credential or stock server, no POST, no secret retention in
receipts for those ten. Exact compiled finite-only and SSE-only omissions
on 16d0c50 independently caught actual 401 on altered transport and 200
on its unaffected peer; both native proof traps101 and mutation runners0,
raw `b0cf9e8e446d7f34ea2dd8e4184c6de70bb9f8363dd60b29bbf03d9f20e2609e`.

Generic stream empty-launch actual baseline and focused queue/worker
and previous OpenCode regression controls on 16d0c50 also pass:
`26aa06f2cc97335fbe39c51fe4d6a26ac51d546b3fa40af694a5bd3d1d3549ca`
and `80d57e9e90948ccd374e61fa93dc8da81494e6cba7967cfb69f36e8bd3f74bee`.
Auth transport tests use only synthetic loopback challenge and independently
checked route/method/status, presence/match booleans, lifecycle closure and
in-memory native output scan; not a secret vault, secure erasure, local
port identity authentication, TLS, arbitrary server reflection, real
OpenCode protocol compatibility or OS window proof.

On added exact d6ed10ff/tree a798d751, five separated native cases all
exit0: 1024 UTF-8 byte credential eight matching requests; 1025 byte
credential, leading-zero origin alias and empty configured origin each
zero requests to either receiver with completed rejection markers.
Authenticated explicit synthetic prompt + explicit reconnect sees 15
matching requests, exactly one matching POST, acknowledgment-cleared
draft, fresh history v2, two opened and closed SSEs, and no secondary
receiver request; all secretFree=true. Raw
`84cb4050e431bf9853c762f7d033575e2d124ad9ad176d9d52bbba7fc51e9709`.
No authenticated Stop/permission proof, malformed raw UTF-8 env input,
arbitrary reconnect schedule, real server, provider or OS-surface proof.

The prior 92 command lines are retained; four distinct commands are
appended (all ten, five extras, finite omission, SSE omission) for 96
total. The actual combined modal/auth 96-entry regression exited 0 on
85fde210db3d3b669e6086385c66e53d1c549960, tree
1dc2855826a6253a601482949dbd2a33c42cd7f3, subsequently published as
d0e56481275aaf911d3858dc198dabd99f953f13 with the same tree. Raw SHA-256
`950d71a4bd5a72ee71f9a93aa8e7270046a9e82efdada57d519e08da376acfd1`.

## OpenCode explicit older-history windows (focused native)

The independent test-only baseline 5c039a3 reached actual HEAD_READY with
50 ordered newest rows, original selected ID and draft, six GETs including
one newest history, and zero cursor GET/POST. The actual older control was
absent (trap101), raw
`50a08771cd4d4ee3500831c4e98cd809db23d3eea0c899d6a2df8f865aac17aa`.
Initial typed result conversion compile-only failure was corrected by
owning six strings; native 1451f67 all five cases then exit0:
`7d0195041ea17f7ff73ef61d6e15d3585ebbe5aef2222c50e0a777a5f74e63b0`.

The actual generated App, ordinary typed host and independent stream
worker now use an explicit opaque cursor with limit50 (no order when
cursor supplied), no automatic requests or retry, current/live values
win on overlap, and a five-nonempty-page bound per accepted current
history. The bound covers at most 250 older additions, not all live
transcript state. Captured base/session/epoch/window/attempt authority
prevents retired replies from merging; fresh newest history resets the
older window. The source guard is not a universal proof of every schedule.

Expanded exact 3a8d127/tree ad663ca48a9d1d08a16ed41076061eb6f1285c25
native all seven exit0: main6/11GET, 503 retry3/8, repeated cursor2/7,
retired selection6/10, retired epoch7/13, retired same-epoch refresh6/10,
budget7/14 (checkpoints/GETs). Total 73 GETs, zero POSTs. Main attests
all50 head identities, actual stream progress and same live handle
while older finite response held, retained draft, unique prepended older
rows, no stale overlap, explicit empty and refresh. Retired cases witness
old transport terminal, held new finite response, inspected current
native frames without obsolete publication, and subsequent fresh history.
Alternating cursor budget case uses one new row per page, five accepted
pages then no sixth activation and actual fresh-window reset. Raw SHA
`fd71d3002d7810b12046b054a2c4503e312edb6859929bad98ada55771c744bd`.

The exact compiled overlap fault removes only the filter guarding current
message IDs before prepend. The actual older GET returned 200; the native
fixture observed stale=1/current=1 instead of stale=0/current=1 and trapped
101. The mutation runner exited 0 after checking this witness (not build
failure). Original five-arm test tip 8253bce receipt
`c88f87f4a7b2ac27380691e8219ebbb86e06090376a3dacf22040f2d5a217de5`;
repeated on final expanded 3a8d127, raw SHA-256
`edc52cf7a1a4b17c08375d2424d13f733243970baab696a0d9565ff8b8bf590b`.

Previous source, native four-mode replay, uncertainty, pending origin,
auth core and extras also exit0 on 8253bce, raw SHA
`40bc5c8275c5ec47c01e925588279da79c2f20d6aa564793c0aab92bd5345775`.
3a8d127 adds only independent pagination test coverage. No exhaustive
cursor-cycle handling, full transcript or scroll-anchor proof, arbitrary
arrival order, exact stock server or physical OS surface. Existing 96
gate commands retained; two distinct pagination commands appended for
98 total. The actual complete 98-command regression then passed on exact
e22be399e0ee2fc01535d9be4029f5b694ebe44f/tree
c59257d97d6b7acb3dcd0764e2891213efef07c8, subsequently published as
0dd028542339dbad5fec508c9a8244cd9885ed72 with the same tree. An earlier
attempt was interrupted after 49 passes, not a product failure. The
replacement ran all 98 original commands from the start in seven
ordered, individually receipted ranges (01–16,17–32,33–49,50–60,
61–76,77–92,93–98); every range exited 0 with clean tracked/cached
diffs and 98 distinct ordered actual pass markers. No skipped commands
or claim of a single uninterrupted invocation.

## OpenCode typed tool names, status and terminal previews (focused native)

Independent test-only f4b6a76 at an actual hydrated native history
reached HEAD_READY with six GETs (zero POST); named history=false and
unavailable tool cards trapped101. Raw SHA-256
`e5601ee65acd09ce30e29a1aa8e2715f93fabeef721e115640a427d211f88c09`.
On 76c26f7/tree f7d3099f, the actual pinned native release and all 12
checkpoints pass, 15 GETs, zero POSTs. Names survive typed history,
snapshot and older-page conversion; historical streaming/running
preview empty; common terminal decoder handles complete text/error
message and partial text, file placeholder without resolution, byte
limit8192 including prefix/separators and entry limit64 with fixed
whole-preview marker. Active live input behavior remains. No
historical input, native/metadata fields or structured error body in
the preview, and no generic redaction claim.

The proof checks exact attached sibling preview for each unique
heading, retains tool handle at live terminal and canonical repair,
separate message-scoped same-ID tools, stale and wrong-session data,
unknown-tool repair, selected B with a reused ID, and fixture-only
hidden/obsolete marker absence on every accepted tape. Direct codec
controls cover exact UTF-8/entry boundaries, malformed consumed
content and unknown historical state. Raw native SHA-256
`2b4a3a8a602bc90332e25ac65a3bef6a568cea2371493afae3e666029d01b4bf`.

Exact test-only 4972c4e checks the ordinary successful heading and
attached preview, then separately compiles a temporary Host with only
the successful terminal preview emptied. Actual delivered success is
witnessed, prior four checkpoints succeed; complete heading retains
its handle, but the oracle prints matched=false empty=true retained=true
and traps101. The mutation runner exits0 only for this semantic
failure, not a compile failure, timeout or transport error.

Existing nine neighboring source/fake/reducer/full loopback,
uncertainty, pending-origin, auth core/extras and older-page controls
also pass on exact 76c26f7, raw SHA-256
`d32b55b3db7c7eacfbfd7ffc18c00985cbab3984c80131d95a91dac64b162678`.
No general schedule/wire proof, rich Markdown/code/attachment
rendering, server-supplied text redaction, stock OpenCode/model or
physical OS-surface evidence. Existing 98 gate commands are retained;
two distinct tool-result commands appended for 100 total. Combined
100-entry regression then passed on exact
5a1582589bc6e0853b02697f60a78c5bd8a1f22d/tree
4cfa4ed0d67a244300e5b78aafa80478cce9a8b4, subsequently published as
f78a08d99b6f850a3a504e21e49bcb52e7e63b3b with the same tree. All 100
distinct commands passed in seven separately receipted ordered ranges
(01–16,17–32,33–49,50–60,61–76,77–92,93–100), each with clean tracked
and cached diffs and zero exits. An interrupted first attempt at the
last range was excluded; that full range was rerun. No skipped commands
or single uninterrupted invocation claim.

## Ordinary typed host and packaged immutable image composition

The independent test-only corrected 5b6a89d checked the actual separate
Gallery and ordinary typed host sources, then received the intended
named combined refusal. This was an explicit feature gap, not a native
runtime mismatch. Raw SHA-256
`b58eba4f1a8c274e660ba67e426db210d5268aa71bfd6439b0db0ead9a8a4b9b`.

Exact product 8c5c8b6/tree b65e4009 passed checked generation and native
release first attempt. The actual ordinary mailbox worker returned the
typed tall result; the proof driver held its acceptance while wide
remained the current exact texture and an unrelated caption committed.
Accepting tall preserved the generated image handle and published the
new exact texture, centered contain geometry and native AX image name.
Rejected reply retained current image; unknown packaged key published
the explicit unavailable image, then wide recovered without extra
uploads. No physical worker/transport delay measurement: the controlled
gate holds an actual completed response. Raw SHA-256
`1e3a1eafd74368b2fdfe39df86f81e2ad7092a53cd73aca9c06611367439a567`.

The three separate actual 8c5c8b6 controls (public, wrong-image,
late-validation-control) passed, checked exit0 and clean source. Public
CLI builds and validates valid local bytes and direct validation returns
zero with no synthetic Host.open marker; malformed bytes run the actual
decoder, name tall and remove the failed binary, also without marker.
Normal no-window check-help startup writes the exact marker, proving
the observer is independent of the validation path. The exact wrong
image compiled mutant receives the tall result but selects wide; after
the actual held-wide checkpoint the texture oracle reports expected2
got1 and traps101. A separate synthetic former-order control starts the
real worker before decoder validation and observes the marker even
though valid validation exits0. Raw SHA-256
`a724ae2e90aa7fbcc41acb70a57f6be52753da9e4e04b8b0bfdf603ebf8a0027`.

Exact test-only 10307fe/tree b6b06f62 retains a separately checked
ordinary-host-free stream worker source, and adding one valid packaged
image is refused by name in both direct and worker generation. The
compiled early-preflight deletion changes only the production hosted
wrapper's early check in its disposable copy; the unchanged library
fallback still validates valid bytes. It exits0 with the real Host.open
marker in a fresh temporary HOME, while the ordinary public validation
path leaves that marker absent. This is an actual semantic negative
control, not a compiler or transport failure. Raw SHA-256
`cd2b79e02ded043d52311efea70bbc7fcd30372ad1b3a2fb6660648197b8f15a`.

Scope: ordinary typed Host with immutable packaged local keys only; no
standing-stream combination, arbitrary host/file/URL image source,
runtime-supplied encoded data, GPU pixels, physical desktop or general schedule proof.
The checked source can return a dynamic *key*, not dynamic image bytes.
The existing 100 gate commands are retained verbatim; three appended
commands run the ordinary native+public proof, wrong-image fault, and
early-preflight deletion fault (103 total). All 103 passed in eight serial segments on exact tested tree ce04b892b52fbda92d846196d49305552aa5e8ec, published as 8bc0be4; no skipped commands.


### Aggregate serialization dependencies (H06)

A named RX memo converting an aggregate to text must observe the fields and
extent it actually serializes, rather than relying only on root object identity.
The same rule applies to aggregate template interpolation. The ordinary
reactive reads, including draft views where applicable, now drive the recursive
serializer; typed host codecs are unchanged.

The pinned RX interpreter provides independent exact values. The test-only
baseline f6e3e9b compiled successfully: root replacement and unrelated writes
worked, but a nested record update made the direct scalar 3 while the serialized
text still contained b:2. The actual native app trapped on that precise
mismatch. Baseline raw SHA-256
`7b7be2420daddcd19aa1631c16d53d7428771c97debb61a1185f2ae66a1e155b`.
The general product fix fde5443 passed all ten corresponding native observations
and retained text handles. Its raw SHA-256
`208c21ea7382a03a9c67eedd21214c5126577367a37cff1c28d438040f43be8e`.

The compiled mutant cad3b71 removes only serializer field tracking, retaining
extent tracking and text formatting. Control observations still pass; the native
nested write again reports the old b:2 text with fresh scalar 3 and traps 101.
Raw SHA-256
`31709f9bcefbcf5cc5edece4e41645773659dd6a01a8f150c635146405eb1c62`.
The expanded test-only 61ece2a passed all fourteen pinned reference observations
and corresponding native frame checks, including same-source list append,
slice replacement, template interpolation, and adding and omitting an optional
record key. Previous nested settings remain correct, and text handles retain
identity. Expanded raw SHA-256
`251a013e3b657ed314b055d29fccf12bfee8622f18ed7292150951754a11d049`.

Run `node --conditions=browser tests/native-serialized-memo/check.mjs native`
and the same command with `mutant-read`. This verifies a synthetic settings and
record workflow, not a specific shipped application's defect or browser UI
parity. Cyclic aggregates, held/latest serialization histories, arbitrary
aggregate graph schedules, and physical desktop rendering are outside this test.
The preceding 103 gate commands remain unchanged; two new commands extend
the gate to 105. All 105 passed on the exact tested tree
343da049ae3b3ddc5af67701cf40fad615a1b2e3, published as f42416f. The
checks were run in serial segments; one interrupted check was rerun, no
gate commands skipped.


### Root-owned Tracker assignment after row retirement (E16)

The actual Tracker can retain a root-owned pending assignment while deleting
the initiating keyed row and adding a new issue. The functional update uses
the current collection, not the pre-await snapshot. The original response
must settle once without resurrecting the deleted issue or replacing the
new one.

An independent pinned RX interpreter fixture uses the unchanged Tracker
declarations and actions, replacing only the native host and visual surface
with a synthetic flight and text projection. All eight observations match.
The compiled native app uses its actual typed host codec, action replay,
native event routing and the retained records. It verifies the original
request and full generational identities, survivor order and open counts,
root and new row retention, completion state, duplicate response refusal
without a new tape or revision, and a fresh successful claim on issue 3.
The matching native run on test-only ad9df90 passed along with the preceding
Tracker checks. Raw SHA-256
`52be06fc21cc2f6a24397168fbe67760446d3cfdbaecd0ef13d8dfa4be16d4df`.
Numeric owner slots can be reused; generation distinguishes the retired
row from the new instance.

Run the existing `node examples/tracker/check.mjs NEW_OUT` gate. No product
change or new defect was needed. This case does not independently test a
compiled mutant, physical host cancellation, all interleavings or OS input;
existing action and ownership mutations cover distinct contracts.

### Imperative failed question snapshots (T12)

The pinned RX R-f-7 contract is that an imperative snapshot of an error throws
at the read. An enclosing ordinary catch receives that failure; this differs
from a graph read that carries an error value. The caller must not evaluate a
later expression, write a success value or dispatch a host operation using the
failed result. Previous ordinary writes retain their existing settlement.

The test-only expanded baseline on tree
`55f0b1957fa9e6ba0bc95344ae4c69c518a7ac0c` produced four exact native
semantic reds, not source refusals or compile errors: a rejected standing
question still showed its error while Inspect reported Value undefined;
a nested call executed the success ledger (101101 instead of 100111);
a failed host argument queued a ping; and a read following an actually
accepted ping reply took the wrong success branch. Healthy reads, the old
committed value during a held refresh and the expression catch control worked.
Raw SHA-256 `4027460b9c2a6808f8192a764f5941b526cee45f8d0e511dcaaccaa369faaf2c`.

The compiler now emits an explicit imperative failure scope with a checked
Blood SnapshotFailure at the named read. Lexical catches and already
suspended action continuations use their own catch destination; a failed
argument does not create a host request. The normal graph evaluation and
question/hold machinery are separate and unchanged by this topic.

The first corrected four cases passed, but a top-level assertion trapped on
admitted plain handlers and named reads in an effect. Independent pinned RX
observations show that the invocation ends while its earlier ordinary write
survives. Both native traps were positively reproduced before the correction
(raw `80c5a34ea2418f85bea8900bf0e8e08d376b27f6d72204f74401d72cd8319295`).
The native invocation boundary now terminates that body without trapping the
frame, and the normal publication and next event proceed. An uncaught explicit
action still receives the named UNCAUGHT_ACTION_FAILURE source refusal.

The final focused product/test tree
`0dd7f7fb562164e5f2ae443e83a3a40e1e7005de` passed nine actual compiled
native arms against an independent RX recording of 49 checkpoints (52
recorded frames, including intermediate effect instants; the native proof
checks the relevant completed frames, request IDs, retained handles, writes,
and branch-specific observations). Nearest catch produced ledger 100111;
failed arguments dispatched no ping; a genuine ping 9 reply was delivered
before the named read, and its catch and tail produced ledger 111 exactly.
A plain callback retained Marker 1 and subsequently reached 102 after
recovery. A named effect read retained Marker 1, then a caught invocation
reached 11, then a new successful invocation after recovery reached 53.
Imperative latest/peek carry the failed message and later successful 42;
the pending verdict reports false in these observed failed/healthy states.
The native core raw SHA-256 is
`5df11347a4bf012cf68c5425a47bb00f610b1050fea06c8473e9ee20c1cdf969`.
The pinned reference JSON SHA-256 is
`206f3ef439fabceb50458ca92343397403ed253fc0e7670e701427fdc75e63a9`.

The compiled mutation keeps the typed failure row and latest path but
disables failure transfer for an ordinary snapshot. Its healthy and held
controls passed; actual failed Inspect again published Value undefined with
Count 1 and the error fallback still present, then trapped at the specific
asserted observation. Mutant raw SHA-256
`088f624fee730e6eb128922ba6f3a00eda535d32fdcbf906c06bf9fd62a89df3`.
No compile failure or timeout counts as detection.

Eight focused commands (ten native compilations) also passed on that exact
tree: actions conformance 32 states/64 edges; joined action 40/84;
optimistic 58/119; both inner and outer boundary cases 18/23 each;
writes 16/25 with both stale/eager semantic mutants caught; standing stream
36 checkpoints; and the retained keyed-owner/peek proof. The two writes
mutants still witness the same wrong draft/committed selection against the
new ordinary snapshot entry point. Concatenated raw logs in that order
SHA-256 `d7df4d0440670115f14cd3316744b83aecd2deab09af1b36ba211e4221d0c691`.

A **separate existing graph gap**, not a regression introduced here, was
isolated from an optional graph probe. On both the untouched prior native
generator at 117bf8a5 and this candidate, the same authored memo
`graphTick>=0 ? (peek(data) catch(error)=>-8) : 0` initially displays
Peek graph undefined and keeps it through the first rejected answer; the
pinned RX interpreter instead retains Peek pending until the tracked tick.
All six actual native graph samples were byte-identical across the two
generators, and the other four matched the pinned reference (explicit tick
gives -8, recovery retains it, next tick gives 42; ordinary graph catch and
latest results also match). This open graph issue is excluded from the
imperative conformance test, not declared green. The two native diagnostic
receipts are
`b75b790a1f4777adee5f1f6f4385f093b58ca783e0a1f4115c73bfb69ec5b2c5`
(prior) and
`cb7cbe4b4d0ab2f9dfe9e1d71ae97a475777bdc2b2c32830e395ef2246d76db2`
(candidate); raw evidence is kept outside the repository. No graph fix is
introduced by this topic.

Run `node --conditions=browser tests/native-imperative-snapshot/check.mjs native`
and the same with `mutant-read`. The previous 105 gate commands remain
unchanged, and these two extend the gate to 107; aggregate execution is
separate from the focused evidence above. This is finite synthetic native
conformance, not all possible catch/ownership histories, pending before the
first answer, effect parameter error-value representation, cleanup order,
typed classes/finally/explicit throws, external error reporting, physical
host transport or desktop presentation. A two-question case whose inner
catch itself awaits again was checker-admitted and evaluated by the pinned
reference, but its native execution is deferred and no conformance is claimed.

### Graph peek retains sampled availability without subscribing

RX E-5 and R-f-4 distinguish an untracked reactive read from the absence of
a value. The previous entry's graph diagnostic is now a separate finite
contract. The authored pending sample remains pending until an independently
tracked input runs the memo; a reply alone is not an input, and a caught error
must not turn the unavailable sample into undefined.

On baseline product tree b142dcb7384ab5ad3c6e04bf712efbd0c58990d9 (test-only
29d8e51), actual generated native replay produced pending-to-undefined sample
failures in peek-tick (2), peek-only (6), and uncaught peek-tick (5).
The tracked control matched. The first-paint default arm also failed its
independent Data control, not just the sample. Baseline raw SHA-256
`6c601f8ba53ca02b12a2fdacb0634467c4f69ba88a641b296c09e3ee234c6523`.
Expanded native baseline b593466 (after correcting test-only Blood proof
types) compiled every arm and observed all 32 frames with independent data and
request controls matching but 2+2+3+3 sample mismatches. Raw SHA-256
`7f1daabc4eeb0d5f40c7227f7fa2db9ab404add80ab41a73bf60e702be72f01b`.

The implementation retains SampledStatus in the memo, without creating
reactive edges. Its loading value and lexically selected failure (including
its position relative to ordinary tracked reads) are stored across draws.
Lexical graph catch restores the sampled failure scope; collection roots the
retained failure. Forecast evaluation isolates the ambient sampling scope.
No mutation of staged-write netting or application-specific handling.

The first candidate passed 56 native checkpoints but independent review
found a separate composition: `str(data+peek(other)) catch(e)=>e.message`.
Baseline 1a7d8ff completed the 28 mixed/unused checkpoints; tracked-left and
unused controls matched, sampled-left failed precisely one held frame.
On candidate 1e06fac, tracked-left acquired three real regressions: the
sample stayed pending rather than A when data rejected while other was
held, on Tick, and after other rejected. No data/request mismatch.
Baseline and candidate raw hashes respectively
`f073313db16e4ee784c3ab885612810e59251f819225fb8474183b34a1a82ca8` and
`547bb1db971dc79f16b022742b3ef67b13a3c6af4f45091a6d5912872492e4e3`.
The correction avoids accumulating a later sampled loading after a lexical
failure already exists, while preserving earlier sampled loading. It does
not solve generalized first-absence ordering in the tracked path.

Product 24526f0/tree 5c7a380a6284221b5255f9029dd2ab3673bcf4a5 matched all
73 actual native checkpoints across ten positive arms. All three independent
pinned RX runs (90 reference checkpoints) also passed. Raw SHA-256
`52b2b136fa4fcf12b56ab91eab32187ead8892fd68548d2a0690a24def6c71ca`.
The two excluded diagnostic arms were separately compiled and rerun for 17
native frames. Sampled-left still fails exactly the prior frame, and the
first-paint seed still differs at initial Data7 and the sample. The sampled
value changes from undefined to pending, not to the unimplemented seed.
Diagnostic raw SHA-256
`cb059689398be78e4b69e37c31d68d969380f0dfb64eaa90567e03d10aca4d07`.

With an independently written comparison, actual compiled mutations of
sampled loading and its later-operand guard yielded respectively the exact
two pending-to-undefined and three caught-error masking mismatches. All
17 mutation checkpoints actually ran; unaffected controls and later frames
matched. Both mutation wrappers exited zero only after exact witness
assertions. Raw SHA-256
`598870799736458e2719c48bc5c6c63fe1d7930f4585d407c11317c26721a495`.
The original optional graph diagnostic was not a shipped-app regression;
the current synthetic native contract does not claim all pending verdicts,
speculative availability and all mixed tracked/peek orderings. See
tests/native-graph-peek/README.md for reproduction and explicit exclusions.

### Nested resumed catch continuation (T12)

On published product 8b3146e1, a new general lexical composition fixture
already passed: after a successful awaited ping, failed named input A enters
its inner catch, suspends on a second actual ping, then reads named input B.
A failed B transfers to the enclosing catch and the final tail runs once.
Each ping has a distinct real request ID. The independently pinned interpreter
and native readouts agree at all 17 checkpoints across three arms, including
unchanged ledger 0 / inner idle / outer idle during both holds. Healthy A
skips the second ping and yields 1001101; failed A with healthy B yields
1010111 / A / idle; both fail yields 1100011 / A / B. The exact compiled
mutation deletes the terminating transfer from the resumed enclosing catch;
both controls and all earlier frames match, but the caught branch's ordinary
tail repeats, yielding 2100111 / A / B. The runner accepts only this precise
witness, not an arbitrary nonzero status. See tests/native-nested-await-catch.
This adds conformance and mutation coverage, not a product fix or a claim
about a reported app mismatch; other nested action histories remain open.

### Standing one-shot first-paint value (T14)

R-7 distinguishes an available initial value from an accepted answer. The
old product fb50c26e generated the same seeded/unseeded question code and
ignored its checked default. Test-only 061a6d0 completed 40 actual reference
and native checkpoints; expanded 4c140ed completed 54, including direct
verdict and initial supersession. Seven seed-only differences (initial
pending instead of 7/14, and premature query publication during a first
replacement) were observed. The remaining 22 full-frame differences were
identical between seeded and unseeded: named/direct pending verdict defects
on failure and named memo during input-driven holds. Raw expanded baseline
SHA-256 `d11a6cd541a5486fe44579bfa1ffe1e24018dc73e4efd1ca5eedf7292ecefe4d`.

Product 22258ca adds one checked first-paint status beside existing pending,
ready and failed question states. The checked closed seed initializes the
value slot once; a first-paint question can hold changed inputs without an
exposed pending verdict. Actual Request.change and ticket authority are
unchanged, and accepted landing already ends the initial state. The regular
value emitter handles closed expressions; dynamic seed bindings/calls are
named refusals because their dependency contract is not established
(the pinned interpreter and compiler's untracked loadingValue differ in
treatment of reactive defaults). Existing seeded-stream refusal remains.

Actual 54 native checkpoints resolved exactly the seven initial differences,
no new mismatch; unseeded request/landing/frame lines identical. All
primary Data/Derived/Query/Tick fields, real typed IDs/arguments/request
counts, stale denial and later accepted results match. The first replacement
answer equal to seed 7 still ends the first-paint status, and the next input
hold has Direct true. Raw candidate SHA-256
`35efbe40fe7cc14d6bf480892c048f61e4286973f02376bd47062d58415007ee`.
The 22 prior probe-only differences are explicitly preserved by exact
expected diagnostic strings; no complete pending conformance claim.

An actual six-frame keyed aggregate test supplies computed literal
record/list defaults, retains both native row handles across the accepted
reverse reply, and preserves quiet error/recovery. A six-frame explicit
rearm test on a writable standing source with a computed record-field seed
shows the initial value, Waiting on a new key, stale denial, retained child
on equal-value acceptance and later new-key recovery. The old graph-peek
seeded diagnostic is also six native/reference frames green and joins the
positive graph suite. This is a general default-value rule, not a reported
app mismatch or held write-back change. See tests/native-first-paint for
the exact compiled seed omission probe, source contracts, and finite scope.

### Standing-question pending verdict (T15)

R-9/H-9 and R-11 distinguish a verdict from an ordinary read of the
retained answer. A new independent, unseeded direct-and-memo fixture
compiled on product 09aeee5. It completed 28 reference/native checkpoints;
16 native differences were exclusively Direct/Memo readouts, not ordinary
Query/Tick/Data or actual typed request authority. Baseline test-only
b3af087, raw SHA-256
`f4c1a7889dd6fecb6da351bedb64008e65692b90f42115e2faf1f0b3063fa235`.

Expanded test-only 6ef3b7e completed 41 pinned reference and 42 native
checkpoints. A quiet re-ask during an ordinary held replacement dispatched
a real second request with the same argument, transferred the hold, and
incorrectly kept Direct true rather than false. The reference interpreter
represents one named current flight; native separately denied the old
physical reply and preserved its view without a new tape or revision.
The explicit rearm arm also exposed an outside verdict reader incorrectly
holding Query1/Data10 rather than Query2/Data pending. The combined
21 differences were 20 verdict-only and one false ordinary hold in that
rearm. Raw expanded baseline
`fabe63cf174e10296bc20e9cc7cb6c66a76dbb613c783c057a99263e6ac413f6`.

Product b987239 uses one ordinary signal cell owned by the standing
question's existing metadata. The actual data, answered-state, failure,
Request.change and ticket remain separate and unchanged. The status signal
is unavailable initially without first paint, false with first paint,
true for a dependency-driven question after a prior accepted answer, false
for a quiet re-ask, and false on every accepted success or failure. The
ask reason is explicit, not inferred from whether a transaction holds.
Named pending? of a standing question reads that cell, so it cannot carry
the retained data's failure or register its ordinary reader edge.
Version/equality, observer and GC mechanisms are the existing ones.

All 42 actual native checkpoints now agree. The actual named probe memo
reads statusOwner4, distinct from dataOwner3, at every frame; ordinary
query/data holding and the explicitly rearmed case both match. Actual
stale different-argument and same-argument responses denied; equal-valued
accepted reply clears true without relying on data inequality. Core traced
raw SHA-256 `529700c0f626619169001ffe60a5bb656406d12b08358ff74dbbc0679610d82a`.
The existing first-paint suite now matches all 54 complete frames, closing
its previously preserved 22 probe-only diagnostics. Normal raw SHA-256
`aeae5ce316018720b02051f44d83603fd41685ff92289e42ee9666f41a3884f3`.
The baseline strings remain historical evidence, not normal allowed failures.
The seed-omission compiled mutant now has exactly its seven original
seed-specific discrepancies; the other probes remain conforming.

The compiled old-value-edge substitution produces the actual data-owner
read and exactly all 21 prior differences across 42 completed checkpoints,
including the rearm misclassification. The compiled accepted-failure
verdict omission produces exactly three wrong frames across 36 completed
ordinary checkpoints: first rejection leaves the verdict unavailable and
two held dependency rejections leave it true. Healthy/equal, quiet and
stale controls remain correct. Exact hashes respectively
`b92c1a8798ec44a13600ff5d2b5178d738e3cbdeca86eacc10cf1c5890ce8be2` and
`a2ccde9273c8dd42bd5ae890ab85f4e87b17e4216f4fb5a4a92476c02c42e900`.
No compile refusal or generic nonzero is a witness.

This is a standing-question status read, not a generalized composite or
derived pending algorithm. The independent reference-only case without
any ordinary data consumer and other ownership/held-write-back histories
remain outside this finite proof. No change to hold accounting, staging
or publication, no app-specific expansion or reported shipped-app mismatch.
See tests/native-standing-verdict.

The supported standing-stream path has a separate typed native App proof:
10 independent RX frame checkpoints and 11 actual native frames, including
a canceled old packet observed independently with unchanged revision.
Initial and later items, dependency re-arm, quiet refresh, terminal failure
and dependency-driven recovery all match. Actual subscription identities
and wire sequence are checked; no producer thread, network or physical
transport claim. Raw SHA-256 `8a0f86cc7031573ca0dc92fa2112b91aea59d9c8b157e61ca84c05c5790a6a44`. Existing stream source controls,
36 actual stream checkpoints and duplicate-packet mutation, all nine
imperative snapshot arms (49 reference checkpoints), and six seeded graph
peek checkpoints also passed on the same product. Strict frontend and
regenerated public Todo golden CLI checks passed. Prior gate116 plus four
standing-verdict commands is120; aggregate gate execution is separate.


### Nested list string coercion (H07)

An Invoice-shaped synthetic nested tags summary deliberately uses string
concatenation rather than JSON serialization. Independent pinned RX
reference repeated nine frames exactly, including both operand orders,
inner edit and append, root append/shrink/empty/reappend, idempotent edit
and unrelated state. Baseline test-only d16d295 on published 309a0d1
completed two actual native App/Loop traces: 18 distinct concat row
mismatches each, all 36 other values per trace exact. `Tags: [object Object]`
and suffix were wrong even for an empty list, while explicit `join("|")`,
`str(lines)`, length and unrelated state remained correct. Baseline raw
SHA-256 `e876c90c3d51af2b8bfe7747df886584acee35081572525b547060ce27485413`.

Product c6f912e uses the existing ordinary `js_string` conversion on both
operands only within the string branch of `plus`. Nested extent/element
reads are the existing tracked recursive `join_list` path. No numeric,
explicit JSON/append/join or held publication algorithm change. Actual
native normal run now matches all 108 values across two fresh instances,
retaining the same text/button handles. The precise old-path generated
mutation compiles and reproduces all 18 exact mismatches each run,
with all unaffected controls retained. Raw SHA-256 normal
`20788d8ec9e47897d9a9d5c57154033558bf813915ad18f495978f91044ad7a0`;
mutation `133d43c39d9d3c61334691febf109c8c5395dbdc0d3db06edf162cbaa65d6178`.

This is a finite language-law proof in the native engine, not an existing
shipped Invoice regression, browser parity, all coercion combinations,
cyclic aggregates, held/latest serialization or another UI feature.
See tests/native-list-coercion. The prior120 gate prefix plus two scoped
commands gives122, aggregate execution separate.

Focused old controls also passed: actual compiler-values normal and
findLast fault (321 baseline values, raw SHA-256
`63af90e0321f60babc1a07300de41ec635950b6ec077c435e6bcb64a897d0b3d`),
native serialized memo controls and nested arm
`b0912b1ea627d86e742c2b6de5cf470b85796bafde7a43e2e211ff4b57ba8cc8`,
and actual Invoice
`69ba36943866393571ce71f4dcf5d06e2970a00088eb1d258bf3d3e130aa827d`.
The separate optional ungated compiler-values source inventory command
failed at the exact same assertion on both the prior tree and candidate
(missing list.flatMap/list.reduce rows); no claim of source census
coverage or repair. Strict reader types and exact public Todo generation
passed.


### Lexical graph availability independent of subscription (T16)

The previous T13 sampled-left one-frame diagnostic is part of a broader
ordinary graph rule. Two independently gated question reads exercise both
lexical orders, caught and uncaught sampled-left, sampled-right, and caught
and uncaught fully tracked-left. A and B have direct status/data controls;
only Tick is an independent external input. Repeated pinned RX reference
44 checkpoints across eight arms (SHA-256
`ef96fbf1d73934890add06041227eab7b07e5ae281b0283d35330558f1f68439`).
Actual no-early-Tick reference proves that B's later accepted result can
re-evaluate a memo whose earlier sampled A was pending/failed; dropping B's
ordinary dependency is not a valid solution. No sampled A edge appears in
the three sampled memos. Baseline test-only 4a0d80c on 60a2fed compiled all
44 checkpoints, with eleven comparable wrong frames: tracked pending could
mask caught earlier failure; uncaught later error could overtake earlier
pending. Actual raw SHA-256
`add36d7d6b65e1a16dea36c655d77b5cc1dc179c255ea9309c93d16f450e349c`.

A separate prior ownership/publication diagnostic is deliberately retained:
`caught-first-recover-a-then-b` / `LandedA` displays A2 natively while
independent RX retains A-error with B held. The actual sampled-left result
now retains -8 in that frame, but dependent tracked results cannot be
compared against a different underlying A state; the tuple is not counted
as lexical acceptance. Both final B acceptance frames show A2/B3 and all
five views 5. No changes to stage/publish/netting or held-value ownership.

Product 43186bb replaces the old sampled-only availability with a first
unavailable graph result shared by ordinary and sampled reads, independently
of dependency collection. A lexical catch resets, discharges its own first
error, and propagates pending to the enclosing scope. `watch` keeps the
existing tracked inputs and waiting influence but uses the stored result
availability. Tracked status changes invalidate ordinary evaluation even
when the source value stays equal. Actual initial A rejection verifies
unchanged value version 0, loading true to false, failure reference zero
to a real error, and immediate fully tracked uncaught A-error. Speculative
calculation remains a separate path. Removed now-unused per-read caught
marker; no app-specific dispatch or captured-error identity special case.

Actual native product 43 comparable / 43 exact and one excluded diagnostic;
raw SHA-256 `ac953bd05aa547c45ee9b271e610bfe3df141c839c813f659416bbd9bf382040`.
Compiled restoration of the prior tracked loading union and late-sampled
loading guard reproduces all eleven exact prior frame discrepancies; raw
`065478e994c38f1d01336faf01f598da2a849605cd9e9143dcc70c427101e202`.
A separate compiled ordinary status-change invalidation omission produces
six exact frame discrepancies, including a correctly observed initial
tracked A rejection now remaining pending despite the direct A error and
unchanged value version. Unaffected healthy arms and actual request/edge
controls remain correct; raw
`dd8a90252f23df64f2a34c7239ed45acf9a66b59b072d1cfba5fb9ace7c4d9bc`.
No compile refusal or generic trap counts as a witness. Reviewable exact
normal, mutant and excluded rows are under tests/native-sampled-left.

The prior T13 compiled mutation witnesses are preserved on the new
availability path: exact two sampled pending-to-undefined frames
`3d76b675a451300e54762ff4e45fd724b11f37051d8ede8785c5c3205cc86091` and
three historical late sampled pending masks
`cdad5cdc492fe8e55ea1ef02f6a30511040b2c2a8491d5955dd1a56d0c4583ec`.
This is a finite ordinary graph availability proof, not every direct UI
expression, composite pending verdict, speculative/latest or ownership
schedule, browser parity, or a claimed shipped app regression.


The entire existing graph-peek normal command now passes all 90 native
checkpoints across 12 arms against all 90 independent reference checkpoints,
including the ten original positive arms, the T14 seeded arm and the
formerly excluded sampled-left 11 (old held-other Tick displays Sample A).
All twelve mismatch arrays empty. Raw SHA-256
`de84525968f01322dc3c063f53105cf9608519915d80d6bbd54eb19d8dabf530`.
This promotes that exact diagnostic only, not the separate LandedA
ownership observation from the new mixed fixture.

Focused adjacent verification also passed without product changes: existing
first-paint normal seeded/unseeded 54 actual frames and authority exact
(`f061e8cb6f8e77f991035c2f5f45dafbebb5e260331d22424d28c035a712b7e2`),
standing-question pending verdict 42 actual frames, including actual
status edge and held data controls
(`a0a5e823d52265a3d5594f1c6717884e5033f0cf17ceb294680833d3a7d5f995`),
and separate typed stream verdict 11 actual checkpoints including one
canceled packet
(`97270b9f3405aac705b729f1e884bdd33bc41bee9cfa9458bf2b188ef4cd28e0`).
Strict pinned reader types and two exact public Todo source regenerations
passed. Prior 122-command gate prefix plus three new mixed lexical commands
makes 125; full gate execution remains separate from these focused runs.

### T17 — composite pending observation without ordinary hold

Pinned RX's composite pending operator collects actual reads, even inside
an inner peek; an outer untracked peek of the verdict is different. Give
a composite status observation its own probe dependency, independent of
ordinary source availability, lexical failures, and held-reader
ownership. A seeded first-paint question can have a real held request
without ordinary waiting or a true named standing verdict; composite
status observes that existing hold, including through a derived owner.
No new request authority, publish/netting, named verdict, or rearm rule
is introduced.

Four independent pinned-reference fixture sets (fresh Runtime, twice):
52 minimal/outer-peek/quote/no-probe frames, 18 mixed/branch/derived
frames, 21 held/quiet-transfer/rearm frames, and ten seed/equal-answer
frames. Native adds three separately observed obsolete physical replies:
104 actual compiled checkpoints, 101 independent reference checkpoints.
The exact pre-product tests complete, with 32 wrong probe rows (30
independent reference differences and two stale duplicates), no ordinary
control differences. The baseline commits and raw receipts are in
tests/native-composite-pending/README.md. Product293a369 introduces the
probe scope and separate read kind; product5b9dcea adds observational
first-paint hold status. Branch-switch edge retirement, outer-peek absence,
ordinary-reader exclusion, no-probe comparisons, and actual typed
request/stale/equal-answer authority are checked, not inferred from text
alone. Equal first answer does not change the data version.

Final product focused native primary52 and adversarial18 pass, receipts
`14d58be96cec19f276d738f9d20d63173ea18fab428fec46fa7e9f095ee3ee34`
and `c9fe70c8d70519935e528a9e28cccb25b06347b37d7e347c92d24b2e3ff032f0`.
Held22 pass `a78b607fe5b630543a0e97b2fb3dea158197397974601e812e13c376bbff88cb`.
Seed12 pass `4b67206da9a3d384533fd872e2919c9110e0faeb645028f9f85ab69515c3900a`.
All mismatch arrays are empty, including the independent ordinary
comparators and named standing verdict. The seeded physical stale
response is denied and the current equal value accepted.

Scope is finite: direct nonstanding/derived/member named probes retain
their existing separate path; speculative/latest, path-specific
held-source semantics, direct composite host argument scheduling, and
all ownership schedules are not proven. T16's independent ownership
diagnostic stays excluded. No held-write-back change, browser or stock
app regression claim.

Compiled negative controls on the final product require the exact
predeclared semantic difference records, not a crash or compiler
failure. Initial-availability omission reaches all52 checkpoints and
four wrong initial rows
(`4c09f0767762a16795a6f526bdd3b8c317160c205acbf99f7de4c73363af67f0`);
missing sampled probe edge reaches all52 and six wrong post-delivery or
re-ask rows
(`7b241586c660662c9010932fafc2eef2eb91c43016caf6b4857aa7986afa8f2a`);
recursive probe reader mistakenly counted as ordinary reaches all16
selected rearm and no-probe rows, with two wrong ordinary ownership
rows and no-probe comparator exact
(`8c6ae26ead3350edfcaecad70aece7e9603dfd7cfecee943c5a2d92b8cc03ad0`).
Seed-hold observation omission reaches all12 with exactly the seed-held
reference divergence and its stale duplicate, ordinary/named controls
exact (`126a1fc71cd240bc3a22c9c2b2e54f2c14535e6775617e27b5f3274066be9839`).
Prior T16 43 comparable rows still exact, one historical independent
ownership diagnostic (LandedA while B held) remains exact separately
(`db04daf1e35693745112f467254e2fef5d11b0ee40686a246f4bce205239297c`).

Adjacent focused native regression commands on the same product pass:
all 12 graph-peek arms, 90 checkpoints, mismatch arrays empty
(`2b4560776f0eb885632778d010886fbbe188f9f9227fbe093fb47a467a191572`);
first-paint54 (`a1d6356f9bf80e6b56d4e2db4dc3d2580c34e982b5be012a01a768e7be0c5fca`);
standing-question42 (`63ab4f3e2557310ca8ce3362bf548fe62e0d83813aad91faaf23386c28ef4693`);
typed stream11 (`ee4a8b93a88bf78ed3b8b8892a8e0780ff40894c2cff966d4b0cde8cb86aba9b`).
Pinned frontend strict typecheck and two deterministic public Todo
regenerations pass. Exact prior125 gate prefix plus eight new commands
makes133; full native gate execution is separate from these focused
receipts.
