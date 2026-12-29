# Native operation semantics (verification-only)

Run source preflight: `node tests/compiler-values/source.mjs`.
Run actual generated native releases (pinned Blood setup):
`node tests/compiler-values/check.mjs`.

Blood 0.0.25 Linux release receipt: the original matched 107/107 at
A, 107/107 at B and 107/107 at A again (321/321). The separately
compiled checked source mutant matched 106/107 at each checkpoint:
only row 32, distinct findLast, was 2 instead of 3. Both executables
and the runner exited 0 because the exact mutant failure was required.
The initial attempted build rejected the test helper named collect,
which collided with the generated helper. Renaming test helpers fixed
that harness-only collision; no expected values or product code changed.

The authored table has 107 expected screen rows for two concrete input
vectors; all 66 currently admitted operation inventory entries have a
representative row. Extra rows cover empty sequences, misses, signed and
nonfinite numeric results, UTF-16 code-unit indexing/reassembly, Unicode
case/trim, negative index/start, stable sort ties, callback item/index/list
and first/last result, original input order after sorted/reversed results,
shallow reference identity, optional missing/present and non-null falsy
values. This is a finite **trace** with two transitions (A→B→A), not
exhaustive exploration of number/Unicode/list semantics. It does not
observe exact callback invocation count (callbacks are pure values here);
sort comparator invocation order is not stipulated. Identity checks are
language-level equality comparisons, not native row lifetime claims.
Actual generated App.start/click/emit and sealed Records.apply are the SUT;
ordered text nodes (not private generated memo/heap fields) are observed.
The runner requires an otherwise-correct native mutant with an actual
checked source substitution `ys.findLast(...)` → `ys.find(...)` to be
detected on precisely the distinct-result row in each phase. No browser,
Solid runtime, JS evaluator or generated-output-derived oracle. Text
formatting is the native projected value contract: a missing value is
displayed as undefined, nonfinite numeric JSON conversion as null.

The plain bracket index out-of-range and dynamic record index into an
explicit annotation remain type-policy questions (see operation census);
no runtime/type policy assertion here. Present bracket cases are safe.
The explicit optional `.at` absent result is covered, independent of
unchecked bracket policy. The reverse-order known duplicate record
spread `{quantity:9,...record}` was rejected by the RX checker ('quantity'
is specified more than once, so this usage will be overwritten); the
supported `{...record,quantity:9}` direction is covered. Unsupported
operations are not retested here: see tests/compiler-operations inventory.

No native row lifetime, memo dependency invalidation, effect timing or
async held state coverage is claimed from the value trace. Those are
separate state-machine/ownership contracts.
