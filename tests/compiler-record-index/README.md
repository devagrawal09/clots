# Checked record index admission

Run `node --conditions=browser tests/compiler-record-index/check.mjs`.
This tests the real RX reader, final checked projection, and generator
without a browser (the Node flag selects an export condition).
Each of 26 synthetic inputs has an independently declared expected
admission or refusal and exact checked type/policy marker. Before the
fix, the first explicit-number fixture was actually admitted with
declaration type number and expression type unknown. On the candidate,
all 13 refusals and 13 admissions pass. Explicit concrete use of unknown
across calls, writes, host arguments, nested access and component props
is refused, while checked literal/narrowed keys and literal equality
guards retain known types; unknown display remains possible.

The helper that widens a proven record's implicit-any lookup to unknown
exists only in the checked projection. It never enters emitted Blood,
which uses the normal record lookup. Unproven native receiver types
cannot select record/list/string operations and are named refusals.
This is source-level evidence; the separate native guard fixture
observes actual retained text. No list/string bracket policy change or
generic type guard promise.
