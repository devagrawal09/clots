# Standing stream worker: independent bounded transport
Focused native release proof verified; hosted network and CLI execution remain separate gates. Direct App acceptance and the ordinary serial typed Host contract are independent. Stream-enabled builder is explicit and private until the real worker gate passes; public CLI still refuses.

Protocol: each stream ticket has one output generation with ordered typed item/terminal sequence. Up to four separate pre-started workers; each has a capacity-one launch channel and per-ticket bounded output of capacity 2. A live blocked/full stream cannot block the independent ordinary serial Host. Payload enqueue precedes the capacity-one shared readiness latch; one latch can indicate several ready messages. Poll scans all worker slots fairly and ordinary reply first on alternating turns. A retired generation is invalidated in App first, output queue closed and cancellation requested, no slot reused until actual done and retained output consumed/discarded. A current ticket denied capacity reports a typed error, not a pending forever or UI blocking. First item or terminal releases the first pending wait; later asynchronous items are independent updates. Explicit headless settle waits for pending ordinary host or stream first delivery, not a live infinite stream.
Shutdown first closes ordinary job input and every stream launch/data input and requests cancellation before any wait. All worker acknowledgements and joins share one monotonic five-second deadline, including ordinary host drain; queued ordinary work is preserved. No second budget or late opening of the normal queue. No worker can access App/Records/arena or window after detach. Host code owns external resource cleanup. Explicit network mode supplies shareable Net/Poll/Clock/HostLookup at entry, not in spawn, and only in this mode.

Native gate must witness: real independent producer emits seq1 and remains open; actual ordinary command returns while stream open/full; one producer full must not prevent peer receiving; two/three typed items in order even when wake signals coalesce; duplicate/stale cannot publish; key change and owner removal close full queues and cancel blocked waits, late old packets can't replace new owner; normal EOF vs explicit failure; leaked or ignored cancel is actual bounded shutdown failure; capacity exhaustion yields named typed error. Positive finite one-shot command and stream-only source check. Plant one exact mutation of cancel/close so full queue remains blocked and proof rejects it, not simply compile failure. No timers or absence inferred from quiet.

Shutdown negative control: omit the exact ordinary input close in the real combined-close helper. With actual runtime initialized, invoke that production helper and inspect the real ordinary and stream channels: every stream launch channel closed but ordinary still open is the concrete wrong result. Close the omitted input explicitly only for mutant test cleanup before the normal shared-budget drain. A timeout is not the expected mutant witness. Source gate checks one shared deadline and both entry/test paths.

Observed pinned Blood 0.0.25 native release (483ec63): all four processes
exited 0 as required. Baseline waits for measured two-item full queue and
actual peer done with item+terminal buffered, observes actual ordinary
Host Ping result while stream full, replaces generation A with B and
commits fresh data and typed EOF/failure, then removes terminal owners.
Premature-reap negative loses the authoritative done peer's data and
terminal (actual semantic witness). Shutdown baseline checks every
actual input closed before any wait; exact omission mutant witnesses all
stream inputs closed but ordinary input still open, then cleans up.
Source-only network declarations and wrong producer signature refusal
also passed.

Not measured here: capacity-exhaustion delivery, deliberately ignored
cancellation hitting the bounded shutdown deadline, all >2-item ordered
worker delivery, network-enabled generated worker, real OS WindowWake,
or final owner removal with a full active stream (the baseline Hide
follows terminal delivery). The direct generated App and standalone
HTTP transport test cover distinct protocol and transport pieces, not
a replacement for these integration tests. Do not claim OpenCode ran.

Three rejected builds preserved before the positive: internal
`std.rt.monotonic_ns` is unbound externally, so use public
`std.sys.Clock.now` with explicit service needs; optional readiness and
active handles must be consumed by move; linear launch channel payloads
require `Channel.close_drain`, with every buffered job's sink and
cancel source released. The active slot replacement explicitly consumes
its previous Option; a nonempty value fails the invariant after cleanup.
Only compiler-rejected product paths and proof clock service were
corrected; no expected outcome changed.

Raw successful receipt SHA-256:
`ecf9c7cd809a57049675fee5e077e442f5e20c3138bd43fa63cee94ef26440a0`.
Rejected receipts in order:
`100a38b6bb54e57d02e5b19336e3b08b649dcea465fa74505fc80ab274b07d48`,
`e9cab532d8272e6801b14911830e96b550667fa6fec95010dcbb1c669627d564`,
`f39b3ccbf9bb5b484216548a2081c2141b88a60c77d39a3343d868688dc12a3e`.
