# OpenCode 2.7.0 native example

Native RX client source and typed Blood loopback wire adapter. The ordinary host ABI and standing-stream item type names are checked by source generation. The adapter uses the typed standing stream producer ABI (produce_events with EventsStreamSink). The actual generated network-enabled app passed the independent synthetic loopback replay on pinned Blood 0.0.25 and the public native build/startup smoke.

No real user server or credentials, model API or outside network are used in these checks. Only a canonical numeric loopback origin entered explicitly in the UI is accepted. The authored adapter supports optional scoped launch Basic authentication; no TLS, remote origin, or general credential UI. The session list loads only its first page. History starts with up to 50 newest messages; Check older messages explicitly loads a bounded older window. Tool cards display names, typed status and bounded terminal plain previews; historical input/metadata are not displayed, and file results are placeholders only. The event stream has no automatic replay/reconnect, and uncertain commands must not be retried automatically. See WORKFLOW.md for the intended acceptance contract and the measured scope below.

Source-only reducer: `node --conditions=browser examples/opencode/check-reducer.mjs --source-only` (the condition selects the pinned RX package entry; no browser). Native reducer: omit `--source-only` to build and verify the 20 observed states.
Source-only full app and generated ABI: `node --conditions=browser examples/opencode/check-source.mjs`. This also checks the ordinary host signatures via the real build helper; it cannot establish Blood type correctness or network capability propagation.

Build and launch (after setting the pinned Blood toolchain as documented in engine.md):

```sh
node scripts/build-app.mjs examples/opencode/app.rx OUT --network
OUT/app
```

### Optional explicit launch authentication

Set **both** `CLOTS_OPENCODE_AUTH_ORIGIN` (the exact canonical `http://127.0.0.1:<port>`
address) and `CLOTS_OPENCODE_PASSWORD` in the child process environment via your
own launch mechanism. Do not supply a password in the URL, command line, UI,
repository or logs. Both absent preserves unauthenticated local fixture mode.
A partial pair, empty/invalid UTF-8 or oversized (>1024 UTF-8 bytes) password,
malformed configured origin, or request to a different origin fails before dial. Neither a finite request nor
SSE follows redirects or retries authentication. A different origin requires a
new explicit launch. This initial Basic adapter uses the fixed username
`opencode` and RFC4648 padded UTF-8 encoding. Basic on loopback HTTP is not TLS or
server identity authentication, and this is not a secure credential vault or
memory-zeroization guarantee. Synthetic tests create temporary secrets in
memory only; no real OpenCode credentials or binary are needed.

The app-side host-capabilities.json declares network as a requirement; the explicit caller flag grants it. No server request is made at build time. Enter the local numeric loopback address and choose Connect; the app never submits a prompt or permission automatically. The fixture is loopback-only. It does not establish compatibility with a real OpenCode server or model. Source-only CLI contract: `node --conditions=browser tests/native-stream-cli/check.mjs --enabled`.

## Measured native evidence

Run `node --conditions=browser examples/opencode/build-loopback.mjs all`
using the pinned Blood toolchain. The actual generated network worker
and App/Loop/Records passed main 29 checkpoints (43 HTTP requests, four
POST, three distinct SSE opened/closed), lost acknowledgment six
checkpoints (10 requests, one POST persisted), and invalid-event two
checkpoints (three requests, zero POST). All processes exit 0 with empty
stderr; no extra unauthorized or retried POST. A live stream continued
while prompt ACK was held, and a new draft survived. A queued retired
stream item was actually observed; a unique fresh third-history marker
proved new accepted history before the final checkpoint.

Actual source generation, independent fake protocol checks and actual
native reducer 20 states passed. The direct wire codec check also ran
inside each full replay. Actual public CLI local/network build and
`app check --help` both exit 0 with real runtime startup and shutdown.
Linux `app check settle tree` returned 1 because the available pinned
Blood build has no Wayland/XCB/xkbcommon native or offscreen surface.
The Loop proof is not a real window, paint or platform keyboard test.
These initial three replays did not test pagination (see the later
explicit older-history cases below), actual OpenCode servers, accounts,
real credentials, TLS, automatic reconnect/replay or general exactly-once.

Successful raw receipts (SHA-256): source/fake
`74fb9409e385fb05d2f503f4081ebadc4993bb4e454b83d90d8b11377c463895`
(attempt 1 has subsequent reducer compiler refusal, not aggregate pass);
reducer `21ed86f3a72be644a313d00937d9818b924a5e09199edb8f757d34e5217ade3d`
(attempt 2 has subsequent loopback compiler refusal);
all three full replays `0eedf780e1d69a4179ab380960b182d21b26c280b16468845d4d466cd9380414`;
CLI build/help `55ffd5070bb2b183576075398078706121a5c37674f62d668f043a424727a7ee`.
Preserved rejected build/semantic intervals: proof clock and authored
wire decoder compile diagnostics
`6735c1b9aaead96a4bcca6cfdbcf87fa2fb2965eab9cd86cbf29f4d6fd4e66bd`;
first full replay reached final checkpoint but emitted it prematurely
from retained history labels (actual prior history count 5 vs 6)
`1e7f8ae485f31cfe33ca86414598519c0c64f0bbbf9282e1fab44cb4a4a18da1`;
CLI surface unavailable `860e84697920f1257147367edfe6cba32c8212c7ddf517a3ef38ad7a84d4c254`.
The barrier fix strengthened the oracle; authored host corrections
consume compiler-checked cursor lifetime/pop without altering wire
validation or the expected response.

### Session identity

The list uses the pinned 2.7.0 `archived=false` query. The wire
`SessionInfo.location.directory` is required and retained as the exact
workspace string; no guessed workspace, and a malformed location or
unexpected archived row refuses the page. A session button includes the
last eight ID characters for quick distinction, title,
state, full directory and full ID. The command panel shows the actual
selected workspace and full ID immediately above Prompt. Selection and
requests always use the original full server ID, never label/title/suffix.
On a new connection or a failed current list response, old rows are not
used as verified selection identity; Send, Stop and permission replies
require a current selected row as well as the existing connection/history
guards. Drafts still belong to the original base+ID. This is not a check
of arbitrary hostile title/path rendering or a real service.

Pinned public SDK evidence: [@opencode/client 2.7.0 tarball](https://registry.npmjs.org/@opencode/client/-/client-2.7.0.tgz),
SHA512 integrity `sha512-o2KF++i1Td+06a1rtfZa02IVeuHXmXoAWB53iVLmrQDsPep/ChjZ0axxVEmHzJNLntnDO2t/w2nzSIOf1ykDjA==`.
`dist/promise/generated/types.d.ts` lines3818–3845 (SessionInfo: required location,
optional archive time), 712–714 (LocationPublicRef.directory required
AbsolutePath), 23 (AbsolutePath string), 4945–4956 (SessionListInput optional
archived boolean and directory string). The synthetic fake returns two
identically titled sessions with different full directory/ID and enforces
the actual list filter. Native replay checks distinct accessible labels,
workspace and ID nodes immediately before Prompt, actual ID-specific
history/prompt/permission/interrupt routing, and no extra POSTs. Direct
codec controls reject missing/empty workspace and unexpected archive.

### History cursor meaning

The pinned V2 message list produces an opaque pagination cursor for any
nonempty page; a cursor alone does not tell the client that older rows
exist. The UI starts with the neutral label "History request: up to 50
newest messages; older availability not checked." The cursor alone is
never described as proof of unseen history. Pinned release source
message.ts:52–60 at immutable commit [0bca64a](https://github.com/anomalyco/opencode/commit/0bca64a044e2313bc4120aabb9b7eef995dcee1c)
was reviewed for cursor behavior; the initial synthetic test represents a
one-row page with a nonempty next cursor and an independent empty page
with no cursor. Source proof and Node fake passed. The historical native
release (before explicit older paging) ran all four scenarios: main 29 checkpoints/43 requests/4 POST/3 streams;
loss 6/10/1/1; invalid 2/3/0/1; picker 6/18/1/3. Every process exited 0
and every opened SSE closed; stderr empty. The picker retained the draft
across an actual held and malformed list, refused unsafe controls, then
accepted fresh workspace/ID and sent exactly one expected POST. Native
attached named records verify the exact adjacent display order Workspace,
Session ID, Prompt, not a traversal of arbitrary matching labels. The
original test incorrectly required equal internal parent handles through
a conditional branch; actual trap was that structural assertion, with
all three exact nodes found. Only the test's structural assumption was
corrected to require successive actual attached labels. Product code and
wire/guard/identity assertions remained unchanged.

Native passing raw SHA-256:
`12ae6cebd1e9f18ba1a8d2cebf8a1744ef1b21e79b90e037e17d8789c9ec10c4`.
Source/fake positive and initial native structural assertion receipt:
`28eb59454c1190aeadf3c1652fcc11884254cc0e1d706ded3dc619f094593149`.

### Explicit older history

Choose **Check older messages** after a history window is ready. The
newest request remains `limit=50&order=desc`; an explicit older request
sends only `limit=50&cursor=<percent-encoded opaque token>`, since the
server cursor already carries order. The older request does not reload
permissions, active status or the newest history. It never sends a POST.
A nonempty page is reversed into chronological order and prepended only
for previously unseen message IDs; current/live rows win on overlap.
Each current window allows five nonempty older pages, at most 250
additional older messages. This is not a global cap on live transcript
growth. A failed request can be explicitly retried with the same cursor;
an empty page, an immediately repeated cursor, or the page budget stops
the control with a separate status. No automatic request or retry.
Refreshing authoritative history restarts the older window; selection,
connection and history-window changes retire previous page authority.
This is not a promise about every server cursor cycle, scroll-anchor
preservation, complete history or stock OpenCode/OS behavior.

Run the independent native replay and exact semantic fault:

```sh
node --conditions=browser examples/opencode/build-pagination.mjs all
node --conditions=browser examples/opencode/build-pagination.mjs mutant-overlap
```

The test-only baseline at 5c039a3 reached HEAD_READY with all 50 newest
rows in order, draft and selection intact, six GETs including one newest
history, and no cursor GET or POST. The absent older action was positively
observed and trapped101; raw SHA-256
`50a08771cd4d4ee3500831c4e98cd809db23d3eea0c899d6a2df8f865aac17aa`.
The initial product compile refused six borrowed-string escapes from the
typed reply conversion; only ownership copies were added before all five
native arms passed at 1451f67 (raw
`7d0195041ea17f7ff73ef61d6e15d3585ebbe5aef2222c50e0a777a5f74e63b0`).

Expanded exact 3a8d127 (tree ad663ca4) passes seven actual native replays:
main 6 checkpoints/11 GETs; 503/retry 3/8; repeated token 2/7;
retired selection 6/10; retired epoch 7/13; retired same-epoch refresh
6/10; bounded window 7/14. Total 73 GETs and zero POSTs. The main replay
keeps all 50 head row handles, preserves the live row and draft through
a physically held page, refuses a duplicate activation, discards a
stale overlapping row, prepends two unseen IDs, and stops on an empty
page. The three retired-authority replays hold the next fresh finite
response after the old page physically answers and verify no intervening
obsolete publication at their positive checkpoints. The budget case
uses alternating opaque tokens with one new row per reply, stops after
the fifth nonempty page, and resets after fresh history. This establishes
the tested bounds and transitions, not all possible interleavings.
Raw SHA-256
`fd71d3002d7810b12046b054a2c4503e312edb6859929bad98ada55771c744bd`.
Existing source/loopback, uncertainty, pending-origin and both auth suites
also passed on 8253bce (raw
`40bc5c8275c5ec47c01e925588279da79c2f20d6aa564793c0aab92bd5345775`);
expanded 3a8d127 changed only the pagination test runner/oracle.

The exact compiled overlap fault removes only the filter guarding current
message IDs before prepend. The actual older GET returned 200; the native
fixture observed stale=1/current=1 instead of stale=0/current=1 and trapped
101. The mutation runner exited 0 after checking this witness (not build
failure). Original five-arm test tip 8253bce receipt
`c88f87f4a7b2ac27380691e8219ebbb86e06090376a3dacf22040f2d5a217de5`;
repeated on final expanded 3a8d127, raw SHA-256
`edc52cf7a1a4b17c08375d2424d13f733243970baab696a0d9565ff8b8bf590b`.

### Typed tool results

Historical streaming and running cards retain their name/status with an
empty preview, rather than guessing from stored input. Completed/error
history and delivered live terminal events share the same bounded decoder:
ordered text content separated by newlines; error message prefixed
"Tool error: " and optional partial content; file entries displayed as
"[File result not displayed]" with no URI resolution, file fetch or
display of file details. Text, prefix and separators count toward the
8192 UTF-8 byte limit; up to 64 content entries. Over either limit the
whole preview is replaced with a fixed limit notice (status retained);
malformed consumed fields, empty required content and unknown historical
status/content kinds are refused. Active live streaming input fragments
retain the existing behavior. Historical input, structured metadata,
native data and structured error bodies do not become display text.
This is not Markdown/code rendering, rich media or general secret
redaction: ordinary server-supplied text and error.message are visible.

Run on the pinned Blood toolchain:

```sh
node --conditions=browser examples/opencode/build-tools.mjs all
node --conditions=browser examples/opencode/build-tools.mjs mutant-terminal-preview
```

The independent test-only baseline f4b6a76 built the release binary,
received actual successful history and reached HEAD_READY (six GETs,
zero POST), but showed the tools as unavailable. Named history
oracle=false trapped101. Raw SHA-256
`e5601ee65acd09ce30e29a1aa8e2715f93fabeef721e115640a427d211f88c09`.
Product 76c26f7/tree f7d3099f passes 12 actual native checkpoints,
15 GETs and zero POSTs, with source signatures, codec bounds and
native terminal independently checked. The attached sibling of each
unique heading carries its own exact preview, not another card's
text. Both history and live terminals cover complete/error, file
placeholder, whole-preview limit and held tool handle reconciliation;
stale terminal/delta, wrong session/message and unknown tool repair
are exercised before canonical history; B selection remains independent.
Fixture-only hidden/obsolete sentinels are checked at each accepted
native tape, not just checkpoint dumps. Neither the fixture nor client
requests a file result. Codec witnesses exact 8192 and one byte over,
64 entries and one entry over, malformed empty/unknown/non-string
content and optional absent partial error content. Raw SHA-256
`2b4a3a8a602bc90332e25ac65a3bef6a568cea2371493afae3e666029d01b4bf`.

The exact 4972c4e test-only variant retains terminal decoding, complete
status and identity but empties the delivered success preview in its
temporary compiled Host. At the retained success heading the oracle
observes matched=false, empty=true, retained=true; the real delivered
event is recorded, the native process traps101 at that assertion and
the mutation runner exits 0. The ordinary pair checks the same heading
and attached preview with matched=true.

On 76c26f7 the nine existing neighboring checks (source, fake, reducer,
loopback all, uncertainty all, pending-origin all, auth all/extras,
pagination all) independently completed exit0; raw SHA-256
`d32b55b3db7c7eacfbfd7ffc18c00985cbab3984c80131d95a91dac64b162678`.
The tool fixture covers scoped synthetic loopback frames, not every
ordering, arbitrary wire structures, real server/model output, rich
file rendering or physical platform behavior.

### Uncertain prompt scope

Each unresolved prompt retains its captured original origin, session ID,
attempt ID, epoch and text. The selected session alone sees and is
blocked by its unresolved attempt; other sessions and a separate local
server with the same session ID do not inherit it. The one ordinary
serial worker still has at most one active prompt in this UI: a held
prompt acknowledgement blocks another send until terminal settlement.
A confirmed current acknowledgement clears only that attempt's unchanged
draft. An earlier-epoch acknowledgement after reconnect or origin change,
or a lost/uncertain acknowledgement, retains the corresponding original
attempt and draft; repeated terminal/reconnect observations cannot erase
other attempts or create duplicates. Explicit acknowledgement removes
only the selected original attempt, not its draft, and is not a send.
Only a later separate Send activation can issue another POST.
The host accepts canonical numeric loopback origins only: nonzero port,
decimal digits, no leading zero. Alternate spellings cannot create a
second usable scope for the same server. The exact native alias probe
tests both valid bounds and rejected alias.
The expanded native two-origin oracle first observed actual red: A's
lost ACK disabled a distinct B session; an alternate leading-zero port
also passed the adapter's old origin check. The initial scope correction
exposed a second draft-loss race. In the explicit ACK-first arm, the new
origin's real SSE headers arrive but its first item remains held. The old
ordinary ACK is actually consumed in App before the stream yields. The
previous guard reads committed base/epoch/uncertainty while connection
intent is held; the original O2/B draft was cleared. The inverse order
(first item accepted, old ACK still pending) passed. The correction reads
`latest` base, epoch and uncertainty ledger for command authority; it does
not change native hold/publication semantics or special-case a session.

Run `node --conditions=browser examples/opencode/build-uncertainty.mjs all`.
Both actual deterministic orders passed 23 checkpoints each (O1 27 GET,
3 POST; O2 21 GET, 2 POST; 2 streams opened/closed per origin), plus
independent native alias control. All output/field/guard/wire assertions
unchanged between the deterministic red and green; no extra POST. The
four earlier actual loopback regressions also passed. No guarantee of
transport exactly-once, persistence across process restart, arbitrary
interleavings, model execution or real user server.

Raw receipts SHA-256: initial scope and alias red
`e8ed217d9300b157fb097a9c03b8725e656356ce54648f8e2d1cb2b73b77abd8`;
intermittent first scope correction (20 of 22, field assertion)
`68e9a2a8a6c31abb7d85b9f1183b043713acd8925beddf31dae9cf922041e24b`;
deterministic ACK-first actual empty draft vs expected preserved, inverse
green `03524999dfadf6e111eb44b7abcf9f74997d526ecdb04ace9f014a8601ff1160`;
fixed both orders and alias
`cbeee23e805358a769c9e00426c6ecbdf31836f408d31b041f23d85032a444ec`;
four-mode regression
`a7e63c443170bde72f839114d71c72ecad3e07f70f35d19c3d42c8e02c578068`.

### Pending origin authority

Editing the address alone does not connect. The visible committed origin
remains explicit until the new requested connection is published; while
that request is held the UI separately identifies the requested origin.
Send, Stop, permission reply and uncertain-send acknowledgment entry
guards require the latest requested epoch to equal the committed epoch.
The old retained controls must not route a command while connection
authority is pending.

The two independent actual native arms gate the new SSE before its
first semantic item, once with an idle old session and a draft, once
with a running old session and a permission. On test-only 0f79ddc all
seven checkpoints in each arm were reached, but the explicit origin
labels were absent, old Send was enabled/routed in the send arm, and old
Stop, Allow once and Reject were enabled/routed in the controls arm.
There was **no old-origin or premature new-origin POST**: only the later
explicit new prompt POST was observed in each baseline. This is a real
misleading interaction/authority defect, not witnessed wrong wire dispatch.

On fixed e86c400 both actual arms passed 7/7: explicit committed/requested
labels during the hold, old retained history/draft, old command controls
disabled and not routed when present, absent permission controls not
synthetically pressed, fresh selected history after release, one explicit
new prompt and zero old/premature POSTs. Each arm saw six old-origin
requests (zero POST), seven new-origin requests (one POST), both real
SSE streams closed and exit 0. Run
`node --conditions=browser examples/opencode/build-pending-origin.mjs all`.
No actual user server, OS surface, arbitrary interleaving or repeated
pending Connect schedule is claimed; no production mutant was run.

Raw SHA-256: baseline
`a3d57866cdcfbc35072e7713500659b846330ca1277ff8652f9f23c566e5a277`;
fixed
`879a8513e3f202c639c32398d4bac3eb8fc352b8e521ca34e02daf46ee708cd2`.

### Launch-scoped Basic authorization: focused native evidence

The test-only baseline had no credential support: correct launch
credentials still got two 401 responses without an Authorization header.
The old unauthenticated fixture and missing-credential challenge controls
passed; eight of ten intended auth scenarios did not. Invalid launch
configurations still attempted transport, including a request to the
other configured-origin test receiver; no secret was forwarded by that
baseline because it did not read credentials at all. The first source
adapter attempt failed Blood service wiring: a non-entry function could
not provide Env.Snapshot without the Env service. That was a compile-only
failure, not a native behavior result. The correction captures exactly
one typed startup context before workers launch and passes it separately
to their owners; workers do not receive Env.

Actual native fixed 6770879 passed all ten original arms. Correct
credentials and both-environment-variables-absent local mode each issued
eight GETs with 200 responses, and finite history/permissions proceeded
with an actual open SSE. Missing and wrong credentials each issued two
requests (finite and SSE), both 401; the former had no header and the
latter a present nonmatching header. Both finished disconnected without
ready command authority. The five invalid/partial/cross-origin configurations
completed without network dispatch. Authorized redirect received exactly two
302s at the first receiver, with no request at the second. Each terminal ran
independently; no timing-only absence assertion or client POST is part of
those original ten arms.

Both actual compiled omission controls on 16d0c50 detected the independently
missing finite or SSE header: the unaffected transport had its expected
matching header and 200; the altered one got 401 and the composed native
proof failed with the exact marker/trap. The mutation runners exit 0 only
when those distinct witnesses occur. Native generic empty-launch stream
baseline, queued peer/independent serial progress, close/reap fault controls,
and existing unauthenticated loopback, uncertainty and pending-origin
workflows also passed on 16d0c50. These are native synthetic protocol tests,
not stock OpenCode or model calls.

All auth receipts record endpoint/method/status, header present/matches
booleans and lifecycle IDs only. The fixture scans native retained records
and stdout/stderr in memory for the synthetic secret/encoding before
reporting a boolean; it does not retain the raw credential, encoded header,
secret-derived hashes or frame dump. This is not erasure or protection
against a local adversarial server, debugger or arbitrary reflected content.

Raw SHA-256: no-auth baseline
`a025d1d5f4dce278b6f74de8fcf1241dbdb5684133c07faabb8dbe41b5ebcaf0`;
service-wiring compile refusal
`3d519baabefcc6afec6ba207b3076f70f5509964b2abecc6d5de4edcc5748cb9`;
fixed ten
`de944a27f2fec9dbaa06cc354661423fdfd3a28ba88a0e2f3bc4a288aa9bd8c4`;
two auth omission controls
`b0cf9e8e446d7f34ea2dd8e4184c6de70bb9f8363dd60b29bbf03d9f20e2609e`;
generic stream baseline
`26aa06f2cc97335fbe39c51fe4d6a26ac51d546b3fa40af694a5bd3d1d3549ca`;
focused regression
`80d57e9e90948ccd374e61fa93dc8da81494e6cba7967cfb69f36e8bd3f74bee`.

Run on the pinned toolchain:
```sh
node --conditions=browser examples/opencode/build-auth.mjs all
node --conditions=browser examples/opencode/build-auth.mjs extras
node --conditions=browser examples/opencode/build-auth.mjs mutant-finite
node --conditions=browser examples/opencode/build-auth.mjs mutant-stream
```

The added five exact controls on d6ed10ff all passed. A 1024-byte UTF-8
credential (byte count, not character count) gives eight matching
authenticated requests. A 1025-byte credential, leading-zero port alias,
and empty configured origin each complete with native rejection markers
and zero requests at either receiver. The positive authenticated
command/reconnection arm sees 15 matching authenticated requests,
exactly one explicit synthetic prompt POST whose body matches the
independent oracle, acknowledgment clears the submitted draft, fresh
history v2 after explicit reconnect, both actual SSE streams open/close,
and no secondary-origin request. All five report secretFree=true.
Raw SHA-256 `84cb4050e431bf9853c762f7d033575e2d124ad9ad176d9d52bbba7fc51e9709`.
Authenticated Stop/permission command paths, malformed raw UTF-8 environment
bytes, arbitrary reconnect histories and stock-server compatibility remain
unmeasured. No actual model/provider execution.
