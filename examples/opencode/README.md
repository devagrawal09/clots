# OpenCode 2.7.0 native example

Native RX client source and typed Blood loopback wire adapter. The ordinary host ABI and standing-stream item type names are checked by source generation. The adapter uses the typed standing stream producer ABI (produce_events with EventsStreamSink). The actual generated network-enabled app passed the independent synthetic loopback replay on pinned Blood 0.0.25 and the public native build/startup smoke.

No real user server, credentials, model API or outside network are used. Only a numeric loopback origin, entered explicitly in the UI, is accepted; no auth or TLS support yet. Session list/history are limited to the newest page. The event stream has no automatic replay/reconnect, and uncertain commands must not be retried automatically. See WORKFLOW.md for the intended acceptance contract and the measured scope below.

Source-only reducer: `node --conditions=browser examples/opencode/check-reducer.mjs --source-only` (the condition selects the pinned RX package entry; no browser). Native reducer: omit `--source-only` to build and verify the 20 observed states.
Source-only full app and generated ABI: `node --conditions=browser examples/opencode/check-source.mjs`. This also checks the ordinary host signatures via the real build helper; it cannot establish Blood type correctness or network capability propagation.

Build and launch (after setting the pinned Blood toolchain as documented in engine.md):

```sh
node scripts/build-app.mjs examples/opencode/app.rx OUT --network
OUT/app
```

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
No actual OpenCode server, account, credentials, TLS, pagination,
automatic reconnect/replay or general exactly-once claim.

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
