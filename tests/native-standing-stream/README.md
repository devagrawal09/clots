# Standing typed stream: App protocol slice (not a runnable hosted app yet)

This is the first general standing imported `await*` slice. The source
contract uses the pinned RX AsyncIterable declaration's actual TypeScript
symbol/item type (including aliases), not source text or an untyped
container. Only direct imported, typed standing subscriptions in native
owners are supported; plain await of a stream, await* of a Promise,
imperative/effect await*, dynamic/non-call producers, unknown/function/void
items refuse before emission. The ordinary promise Host ABI/serial mailbox
is unchanged; the source plan now separately identifies plain, promise
and stream return modes.

The actual generated App has separate typed HostStreamCall and
HostStreamReply (Item/End/Failure), subscription records with copied
call conversion, live owner instance + generation, monotonic ticket
and wire sequence, one first-wait hold, and a cancellation journal.
Ordinary one-shot and stream questions share input capture, first-wait
setup and accepted-value/error publication. Later items do not resume
ordinary actions or decrement the first wait. Key changes/refresh and
actual owner release invalidate authority before requesting cancellation.
Retired sources are not rooted by the stream; only active target/args
are retained until producer conversion. Parked content is not retired.
Clean End after an item retains the last value; empty End becomes
`stream ended before first item`. Failure lands into the native error
boundary. No automatic reconnect. Sequence gap/duplicate, wrong
method/variant, stale owner/ticket and late terminal/item must reject
before encoding or publication. End is a terminal packet at the next
wire sequence, not an extra user value. These terminal and wire policies
are native contracts; the RX pin does not define the native transport.

Run `node --conditions=browser tests/native-standing-stream/source.mjs`.
Actual baseline had no RX diagnostics but refused await-stream line20.
Four positive scope/ABI controls and nine named refusals now pass,
including scalar/record alias, actual typed Ping, and ordinary code with
no stream ABI. The existing 45-case compiler admission passes with the
old blanket stream refusal replaced by the still-unsupported imperative
await*. Strict TS passed. Shared question factoring changes ordinary
generated source but does not change its Host API; official Todo is
regenerated exactly. Existing native behavior must be rerun.

`node --conditions=browser tests/native-standing-stream/check.mjs`
builds the actual generated App plus an independent native Loop/Records
proof. It delivers typed packets directly through the real generated
App.accept_stream seam (future worker calls the same seam); ordinary
Ping calls execute the actual generated typed run_host and deterministic
Host.ping, not another artificial App. It observes 36 exact completed
checkpoints: initial open, independent command before first and later,
two distinct same-text payloads, visible journal, duplicate/gap/wrong
variant rejection, key reload and same-key refresh, owner removal
before/after values, fresh owner generation, terminal empty/error and
recovery. Packet IDs are learned from actual generated subscription
records and typed call args. This is a bounded ordered trace, not
an exhaustive interleaving or hidden heap proof. The disposable
sequence-check mutant must accept the specific duplicate and display
Data:99:bad plus its journal entry; a crash or timeout is not a witness.

`--source-only` verifies actual generation and exact unique mutant
anchor. Actual pinned Blood release completed all 36 baseline checkpoints on
cc9f198. The exact native mutant visibly accepted Data:99:bad and its
journal entry. Both processes exited 0 as intended; raw receipt SHA-256
`c2d2335f0320fd849904982d69814f4bfef1229f1b1ee5b07d814bf9ba08bff4`. Real worker creation, bounded queues, native
wake/readiness, cancellation/join and producer lifetime still need
implementation and tests, including the separately verified loopback
transport. The cancellation journal here is logical intent, not
evidence of network or thread cancellation. The current CLI deliberately
refuses stream apps (including --print) with a named worker-integration
gap; no fake producer, polling, dynamic backend, server-driven UI or
OpenCode support claimed. Continuous stream feature must not be
published before actual worker integration and full green native gate.
