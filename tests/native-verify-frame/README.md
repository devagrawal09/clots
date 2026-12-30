# Native frame recovery (R05/R06)

Run `node tests/native-verify-frame/check.mjs baseline` and
`node tests/native-verify-frame/check.mjs mutant` using pinned Blood.

The native fixture is a real generated RX App with count and controlled
field, routed via the WindowApp adapter. The probe is copied into a
temporary Clots package to call the **actual** private WindowApp
window_event/emit_window/settle_window and Loop recovery, not a duplicate
retry implementation. Test-side FFI declarations and a C instrumentation
wrapper around the existing tests/ui fake host invoke the real fake-host
partial AX / refusal behavior; production files and ABI are unchanged.
This is a fake receiver, not an OS window test.

## R05 malformed inputs

Actual five bad tapes: stale revision, wrong port, split UTF8 scalar,
out-of-range span and unsealed. Valid prefix cannot publish. Three
malformed button routes: stale displayed revision, wrong event kind and
out-of-range value span. Then an actual editor proposal is routed with a
malformed span before the real valid proposal. Rejected routes leave
application revision and emitted tape unchanged; valid button and field
each publish once (revisions 1→2→3). The invalid tape UTF8 test is not a
claim that an event with valid byte span but invalid UTF8 is rejected:
event decoding may be lossy. No claim that local speculative editor
text must be unchanged on rejected application routing.

## R06 bounded prepared-frame retry

Each baseline history observes actual generated handler routing and emit
queries. Exactly one route, one accepted route, two emit queries and two
sealed emissions (initial frame and update) are required in each history.
The probe observes real fake-host attempts/acks and final retained
revision and Count:1, checks Count:2 absent, one acknowledged AX and one
acknowledged frame, and checks actual AX/frame text contains Count:1.

| Fault channel | Refusals | AX attempts | IME cursor attempts | Frame attempts |
|---|---:|---:|---:|---:|
| None | 0 | 1 | 1 | 1 |
| AX reject before apply | 1 | 2 | 1 | 1 |
| AX reject before apply | 2 | 3 | 1 | 1 |
| Partial AX then fail | 1 | 2 | 1 | 1 |
| Partial AX then fail | 2 | 3 | 1 | 1 |
| IME cursor fail | 1 | 1 | 2 | 1 |
| IME cursor fail | 2 | 1 | 3 | 1 |
| Frame fail | 1 | 1 | 2 | 2 |
| Frame fail | 2 | 1 | 3 | 3 |
| Persistent frame fail, diagnostic drain | 8 | 1 | 8 | 8 |

For the persistent case, first submission + three retries fail, retaining
unacknowledged revision 1 while records are already revision 2. Another
actual input remains blocked through three more failed retries. The
test then clears the fake refusal and drains the existing prepared
frame; it does not call actual OS close. One application update is
published as revision 2. The probe compares prepared-frame text and
draw-count/flag hash signatures across attempts (not all GPU bytes or
cryptographic equality); it does not assume cross-channel receiver
atomicity, or exactly-once cursor attempts.

Blood 0.0.25 Linux release: both separately compiled executables built
first attempt, valid endpoints and all ten baseline histories passed,
FRAME_BASELINE_EXIT=0. The mutant changes only the actual Loop.retry
submit guard in the temporary copied package. It positively reaches
the incorrect acknowledgement witness:

    WRONG retry publication/ack: step 3 refused 1 AX 1 IME 2 frame 1 ack 0 published 2

A failed frame was not retried, yet revision 2 was marked published.
The mutant runner exits 0 only with this semantic marker, not on a
compiler failure, trap or timeout. FRAME_MUTANT_EXIT=0. No production
changes, no OS window/paint claims, no arbitrary fault-order coverage.
