# Native stream transport prerequisite (native release verified)

This is a standalone public Blood transport probe, not Clots runtime
stream support or an OpenCode integration. It uses only the pinned
Blood release and a synthetic loopback server owned by this test. No
browser, external request, polling HTTP requests, account or service.
The test's native entry refuses URLs not exactly numeric loopback
HTTP authority with a decimal port in 1–65535. Server binds an ephemeral
127.0.0.1 port; the native client uses LiteralLookup, TlsNone and no
redirect. No default app capabilities are broadened. The pinned public `http` package
declares Fs, Process and Random as well as Net, Clock and Scheduler; the
standalone package grants exactly that dependency capability ceiling.

Run `node tests/native-stream-transport/check.mjs` using the normal
pinned BLOOD_BIN, BLOOD_SRC and BLOOD_JOBS=1 environment.
The runner builds before opening its local listener, bounds the child
and stream-close waits, closes its sockets, and records the full local
request/response event journal. Five concrete modes, seven expected
HTTP requests; no reconnects. The native transport reads one byte per
read (regardless of server-side TCP write coalescing). Expected evidence:

- Real reader thread receives exact UTF-8 multiline SSE before end.
- Independent HTTP POST returns while the same GET socket remains open;
  only that POST releases the next three stream events.
- Capacity-two queue returns actual Full(item 4), one readiness token
  covers queued values, and reading preserves order.
- Actual forwarded public Poll wait returns zero while last stream held;
  cancellation returns typed Cancelled, closes stream, joins worker.
- Closing a full queue returns original undelivered item 4; both
  previously queued messages are preserved; reader joins.
- Clean end, invalid event kind and oversize payload each have a distinct
  typed terminal; no extra item.

A real zero-return Poll wait does not prove the next kernel syscall
was active when cancellation was requested; a Full result and later
Closed(item) do not prove precisely when blocking send entered.
Do not claim these timings or a Clots worker/UI property. The fixture
uses a real OS thread, not a simulated Poll result. It is not a general
SSE JSON schema/reconnect, remote HTTPS/TLS/auth, multi-stream fairness,
OpenCode, generated host ABI, native wake/UI integration or performance
test.

Pinned Blood source 427981f4d5a53da52eaa1f70b75170bd23c2de46:
the public StreamConfig/HttpStream APIs and cancellation/idle behavior
are in pkg/http/h1/stream_client.blood:52,1317–1350,1686–1709;
typed errors in pkg/http/client/error.blood:30–77; public channel
send errors/API in std/sync/channel.blood:22,2485–2520;
CancelSource and cross-thread handles in std/tasks.blood:1567–1624;
Thread.spawn/join in std/sys/thread.blood:126,192. Actual native release, Blood 0.0.25 / Node 24.24.0, executed 5/5 modes
successfully. Observed terminal codes: read Cancelled 21; full queue
Closed item 22; clean EOF 0; invalid-kind 31; too-large 32. Exactly
seven actual requests (five GETs, two POSTs); all five stream responses
closed, clean only had server `writableEnded=true`. Both held GET arms
received the exact first UTF-8 item, accepted an independent POST before
server end, then reported actual Full(item 4), two queued and one wake
latched. Read drains 2/3/4, witnesses zero-return real Poll wait and
cancels. Full closure returns the original undelivered 4 while preserving
2/3. Both reader threads joined; no extra queue item. The clean arm
observes item 1 before its terminal queue message, not necessarily before
physical server end. The kind/size terminals are adapter checks, not
claims that the HTTP library itself enforces application event semantics.

Initial compile-only failures retained in the work receipt: the package
capability ceiling lacked Fs/Process/Random; live Net/Poll/Clock/Lookup
needed entry wiring (shareable services), leaving Tasks/TlsNone local to
the reader; fallible text logging after Thread.spawn left a linear handle
unconsumed on error. Only these test harness declarations and logging
were corrected. No production files, event sequences or assertions changed.

Run exit 0, successful release attempt raw SHA-256:
`37ae8dc745c229c9831f4d2910db7743a64d31aa4540e1e16018dfc834f24de4`.
Earlier rejected attempts raw SHA-256 in order:
`132425fae043dba8cbcb186064fdc7daef6c7bd89288a0324d27f4639a5e3bef`,
`1cc5de824ebaa85dcc42853fffdead4b1f1b36d6b73b0374c37b1498de50c337`,
`0005298a1822b5c61d3d877c17305fc0cd96fad3793cb64da19598a817e32709`.

Standalone prerequisite only, not an OpenCode2.7.0 execution or a
Clots production stream implementation. No mutation/fault suite in this
probe beyond the explicit malformed application event inputs.
