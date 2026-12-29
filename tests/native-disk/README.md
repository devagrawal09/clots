# Native Notes storage contract

Run as a non-root POSIX user with the pinned Blood source/compiler and RX:

```sh
node tests/native-disk/check.mjs
```

The test entry imports the real Notes API. The compiler emits the typed ABI
and actual host mailbox, and the check runs the existing Notes host.blood
in isolated, marked temporary HOME directories. It checks exact typed
replies and persistence across process restarts, read-only failure and byte
preservation, version-1 migration, damaged files, stale temporary files,
same-process damage/retry, 65,108-byte text, and queue drain at shutdown.
The Notes user interface is not tested by this storage probe: it still
requires a native-element port.

## Independent bounded persistence model

In addition to the existing native worker/disk probes, the model enumerates
all 64 ordered pairs from an eight-operation alphabet within a fixed
13-operation lifecycle spine, in both one-session and restart-every-step
schedules. All 1,664 operation replies and 128 fresh terminal reads matched
the independently calculated notebook state in pinned Blood 0.0.25 native
release. Each restart step examines actual disk state; read-only/rejected
operations must preserve exact bytes. These are pair-complete sequences,
not all length-13 sequences or concurrent writers.

24 deliberately malformed schema/counter/membership/version inputs were
each checked through all seven ordinary host methods and a fresh restart;
actual receipts and unchanged malformed bytes agreed with the oracle.
Valid last-safe IDs, exhaustion sentinels, empty collections, clock gaps,
monotonic IDs and nonunique folder names have positive controls.

The separate actual host mutation test compiles a disposable copy of
Host.saveNote with exactly the clock increment omitted. It requires the
real worker to return a successful but stale save revision 11 (expected
12), persisted edited title/body and matching stale revision in the file,
then successful new process reload. Only the independent comparator's
precise expected mismatch counts as a catch. Actual run passed the
negative control. A build error, arbitrary exception or missing restart
does not count.

Replay normal check.mjs and check.mjs --mutant-save-clock with the pinned
native setup. Actual filesystem behavior is tested in isolated temporary
homes; no concurrent-writer or process/power-loss crash-atomicity claim.
