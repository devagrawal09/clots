# Same-key record replacement with retained standing input

Test-only fixture on the direct-backed key candidate. The initial A
question is answered; the native row expands, then an ordinary refresh
creates a distinct held A request. Replace that row with a fresh backed
record of the same key and title B. The actual B request must appear from
that activation itself, before the old A reply or any unrelated event.
Observe the requested B, retained committed A title/answer and row owner
through the held change. Offer actual stale A response 99; it must be
drained without publishing. Then offer actual B response 20, verifying
title/answer B and original expanded owner.

The proof uses the generated App's typed host request IDs/args and
acceptance, actual Loop and attached native records, no artificial
network delays, no browser, no manually invented host scheduler. Source
checks include the exact typed Host signature. Initial draft without
an errored boundary was correctly refused UNHANDLED_FAILURE; the
fixture includes the native error boundary and uses success replies
in this bounded history.

```sh
node --conditions=browser tests/native-backed-key-question/check.mjs --source-only
node --conditions=browser tests/native-backed-key-question/check.mjs
```

Actual native result remains unmeasured. No product edits in this topic.
