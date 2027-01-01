# List coercion in an Invoice-shaped summary

The tested language question is whether a concatenation with a string is
ordinary list string conversion, recursively reading its current elements,
not JSON serialization. `lines.join("|")` and `str(lines)` are separate
controls, not equivalent spellings of `+`. Both operand orders exercise
`+`; inner element mutation and inner extent mutation happen before root
replacement. Idempotent edit, unrelated state, shrinking, empty and
reappend checkpoints preserve important controls. This is synthetic and
not a regression claim about an existing shipped Invoice app.

Independent pinned RX interpreter fdbcad921c6bc1cae59cbebe9905eeabc480e88f:
9 checkpoint frames from two clean Runtime instances matched byte-for-byte
(SHA-256 0de867aec6adac2b1edf5267a83abd6453c63b45c46b5618469761606838f2c9).
The same declarations and actions are checked by the actual native
frontend; reference HTML is solely an inert text transport. The checked
native generator accepted (136647 bytes). The pre-supplied four-frame
reference kit was also reproduced exactly (archive SHA-256
24aa39d8b6153792a4ff781667971e0b11d3353cf9287d2d78bd2f5dc2cc8df1).

Source preflight: `node --conditions=browser tests/native-list-coercion/check.mjs --source-only`.
Actual baseline (test-only d16d295, published base 309a0d1):
`node --conditions=browser tests/native-list-coercion/check.mjs baseline`
with the pinned Blood environment completed both native traces of nine
checkpoints (18 distinct concat differences per run, all 36 other
rows exact). Both operand orders emitted `[object Object]` even for an
empty list, instead of recursively reading elements and extents. Raw
SHA-256 `e876c90c3d51af2b8bfe7747df886584acee35081572525b547060ce27485413`.
The actual UI works through typed native buttons, the existing Loop/tape
integration proof and retained text/button handles, logging every value
at settled revisions. This is not browser paint or arbitrary heap proof.

Product c6f912e normalizes both operands of the admitted string branch of
`plus` via the existing `js_string`. The recursive `join_list` path
already tracks extent and element reads and preserves UTF16 units. The
numeric branch, raw append helper, explicit `str` JSON and `join`
contracts are unchanged. Native `native` mode now matches all 108 field
observations across two clean App instances, raw SHA-256
`20788d8ec9e47897d9a9d5c57154033558bf813915ad18f495978f91044ad7a0`.

`mutant-concat` restores the precise old generated operand conversion,
compiles the actual mutant and executes the same two full traces. It
requires the 18 exact prior discrepancies and independently matching
join, JSON, length, state and handles; raw SHA-256
`133d43c39d9d3c61334691febf109c8c5395dbdc0d3db06edf162cbaa65d6178`.
No compile failure or trap alone counts as detection. Historical
`baseline-mismatches.json` is an exact comparison, not allowed normal
failure. Run normal and mutant modes on every native gate.

Existing compiler-values 321 native values (and its independent findLast
mutation), nested serialized memo and actual Invoice controls passed. The existing string
.concat accepts string arguments; an additional source-only `.concat(lines)`
probe was rejected by the pinned checker (`string[][]` is not assignable
to `string`), so no unsupported overload was forced. Template interpolation
preconverts through `to_text`, whose JSON path remains unchanged. No
held-value write-back, Mac UI, pending or async semantics change.

The optional ungated `tests/compiler-values/source.mjs` inventory assertion
failed identically on the exact prior product tree and this candidate:
`list.flatMap` and `list.reduce` are missing from its authored operation
rows. This pre-existing source census gap is retained as evidence, not a
coercion regression or a passing test. The actual compiler-values native
command passed its 321 values and existing mutation. Strict reader TS
and two exact public Todo source regenerations passed.
