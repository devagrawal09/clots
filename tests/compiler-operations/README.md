# Checked operation census — frozen compiler

This verification-only inventory checks every row of `frontend/reader/operations.ts` against
an independently authored real RX case. Each gets its own program. For admitted rows it runs the
real reader and generator, extracts the exact checked answer expression and its lexical region,
records AST shape and receiver/result type, and invokes the same expression emitter on that
specific expression. This is not a regex on the operation table or on helpers bundled in all
programs. Shared-helper distinctions (trim flags, reverse search, index vs predicate, filter vs
map, optional guard) have extra lowering markers. It does not execute the emitted native code.

Baseline: published effects tree b661909f (local content 5fd264d6), RX fdbcad92, TS 6.0.3.
No production changes, no native build or browser execution.

## Observed results (129 independent inputs)

| Scope | Result | Count |
|---|---|---:|
| 99 inventory rows | Checked receiver/result and intended lowering, generated | 66 |
| | Precisely named operation refusal by Clots reader | 21 |
| | Global symbol rejected earlier by RX checker (UNBOUND) | 12 |
| 30 additional controls | Checked/generated lexical name collisions, record properties, string plus, dynamic unknown record read | 7 |
| | Rejected wrong arguments/receiver/first-class builtins/unguarded optional/invalid spread/explicit any/wrong style | 20 |
| | Checked type difference for out-of-range bracket index | 2 |
| | Unexpectedly admits dynamic unknown record index into explicit number | 1 |

All declared inventory rows agree with actual admission/lowering for these examples.
Refusal of Number/Math/etc is earlier than the inventory: no claim that the exact
Clots diagnostic was reached. Fetch and until were tested in valid imperative/async
contexts and get their named refusal. A local function merely named map, Number or reduce
is accepted and lowered as a lexical function; record length/indexOf fields stay record reads.

## Three strict source-level type discrepancies, not native-run results

- A list's `value[99]` checks as number; a string's checks as string. Both emit
  `index_value`. The pinned runtime returns Missing for out-of-range string access
  (values.blood:455–465) and for missing list cell (fetch, 206–208). `at(99)` is
  checked optional and a required number/string annotation is actually refused.
  Native proof should check read/display and downstream typed operations when absent;
  this census finds a mismatch in the type surface, not a measured rendered failure.
- With `source value := {quantity:2}; source key := "absent"`, the dynamic
  `value[key]` expression has checked type unknown, but `answer: number = value[key]`
  is admitted and generated with declaration type number. The emitter uses
  `record_item` (values.blood:468 onward, can return Missing). Reader options
  (read.ts:69–74) omit noUncheckedIndexedAccess and set noImplicitAny false.
  Explicit any sources are refused separately. The intended check that an obviously
  absent/unknown record read can't be assigned to required number fails. No automatic
  production fix, no guessed policy or native consequence.
- First-class prelude map reference's diagnostic says `value.map`, not
  `prelude.map`; actual refusal remains honest, minor wording question.

The two bracket-index controls and the dynamic-record typed assignment are deliberately kept as failures in strict mode. The wording observation is not a fourth failing case. These may be inherited RX/TypeScript typing policies; they are not confirmed Clots defects without checking the intended language contract and actual native behavior. Report mode produces
all receipts and exits zero solely to allow a census; never label it a passing semantic gate.
This test is not registered in the normal native gate during the implementation freeze.

## Replay

After the pinned frontend setup:
```sh
node tests/compiler-operations/check.mjs /tmp/ops --report
node tests/compiler-operations/check.mjs /tmp/ops-strict
```
The second exits 1 on the observed three discrepancies. CSV contains each input,
classification, types and diagnostic; JSON also preserves the full authored RX,
checked expression AST, actual expression-level emitted Blood and full-generation SHA.
No tests are skipped, but only the enumerated examples (not all value domains or overloads)
are covered. Next: derive direct native expected-value/refusal properties for these exact
cases, including the missing/unknown access controls; do not modify implementation while frozen.

## Checked-record follow-up

The original census and its three discrepancies above are historical.
After the checked-record projection fix (on style topic 0af336b), an
actual new report run covered all 99 inventory rows and 30 controls:
73 checked/generated, 21 named Clots refusals, 12 earlier RX refusals,
21 other reader refusals, and **two checked type differences** (only
the unchecked list/string brackets). The annotated dynamic-record
number now refuses, and the unannotated unknown case still generates.
The report mode exited 0 for inventory only; strict report replay is
still expected to fail on the two separate bracket policy gaps. The
new strict `tests/compiler-record-index/check.mjs` source gate and native
positive guard fixture are separate. No claim that historic native
diagnostic observations were rerun on the new checker.

## Checked bracket follow-up

The authored RX projection now checks potentially missing ordinary
list/string bracket reads as optional. The actual strict operation
census on record+bracket source ran all 99 inventory rows and 30
controls and **exited 0**, with 75 checked/generated, 21 named Clots
refusals, 12 earlier RX refusals, 21 other reader refusals, and no
unexpected admissions or checked type differences. Both ordinary
and out-of-range bracket rows expect optional, while the record
required-number case stays refused. The historical counts and native
diagnostic observations above are not current source policy or current
native results. The strict source census is now in the default native
gate; native guarded value and Todo checks remain separate.

## Native collection follow-up (current checked type policy)

The earlier frozen and checked-record/bracket reports above are historical.
On exact published OpenCode tree `98e1894a` and the seeded fold/one-level
flatMap source staged on it, the real strict census ran all 129 independent
inputs on both sides, both exit 0. Before: 75 generated, 21 named Clots
refusals, 12 earlier RX refusals, 21 other reader refusals. After: 77
generated, 19 named Clots refusals, 12 earlier RX refusals, 21 other
reader refusals; **only list.reduce and list.flatMap changed** from
named refusal to exact checked expression generation. The other 127
rows agreed on verdict, declaration/expected mode, expression, checked
receiver/result/declaration, diagnostic, generated SHA-256 and specific
expression lowering. Both prior optional bracket and dynamic-record
unknown checks remain as currently defined. This is a source result,
not the native fold behavior or generalized list overload coverage.
