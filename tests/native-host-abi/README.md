# Native generated host ABI contract

This test exercises an actual typed RX import alias, generated request and
HostCall/HostReply, nested typed records, arrays and options, actual worker
and the generated App.accept/Records path. The literal independent expected
values distinguish missing and empty strings, zero, boolean, Unicode and
ordinary host error text. The captured call survives the source heap
lifetime; closing/joining the actual worker provides a positive endpoint
to count replies after repeated submit. Test the saved argument identity,
original method, wrong signature, mismatched reply, duplicate/unknown ID,
and output. The worker is serial, not evidence of parallel execution.
One disposable generated string encoder mutation must reach the real worker
drain then fail the exact expected screen check, not merely fail compilation.
Run node tests/native-host-abi/check.mjs on the pinned setup; optional
--mutant selects the separate negative probe. No browser, real outside
service or user data is used.

Pinned Blood 0.0.25 native release baseline successfully drained the actual worker and passed all typed ABI and rendered values. The separately compiled real generated string encoder fault reached ABI_WORKER_DRAINED and then VERIFY_ENCODE_MISMATCH: name:reply-β, at the actual screen assertion, as required. Both test commands exit 0; the expected mutant process fails. This is one nested typed native case and a targeted mutation, not a complete codec type/alphabet or concurrency proof.
