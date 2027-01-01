# Imperative failed snapshot control flow

Pinned RX R-f-7: a named imperative read of a failed equation raises its
failure at the read, unlike a graph's error value. Earlier ordinary writes
remain under their normal settlement; later writes/calls on that failing path
do not run.

The independent pinned interpreter records 49 checkpoints/52 frames. The
actual generated Blood app exercises nine completed native observation arms:
ordinary failure and recovery, healthy committed read during a held retry,
expression catch, nearest nested function catch and ledger, failed argument
with no host dispatch, real awaited ping followed by a failed read and
once-only catch tail, uncaught plain callback, named effect read and recovery,
and explicit imperative latest/peek/pending probes. Typed synthetic replies
use the actual App.accept and native Loop event route. The named uncaught
explicit action is separately rejected by the reader.

Run:

```sh
node --conditions=browser tests/native-imperative-snapshot/check.mjs native
node --conditions=browser tests/native-imperative-snapshot/check.mjs mutant-read
```

The compiled mutant disables only ordinary failure transfer in the actual
generated helper, preserving the typed failure row and latest path.
Healthy controls must pass before the exact wrong success frame and trap
are accepted as detection. Source-only uses --source-only; baseline,
expanded-baseline and boundary-baseline were historical red controls against
their corresponding earlier implementations, not passing gate modes on
the corrected product.

The separate native-nested-await-catch suite covers one nested resumed catch
composition. This remains finite snapshot/ordinary catch coverage, not all
nested await and owner histories, the first pending read without a committed value, typed
classes, finally, explicit throw, effect cleanup/error-parameter semantics,
external reporting or desktop/physical transport. The separate old graph
peek/pending gap is documented in docs/verification.md; it is not hidden
as a passing observation here.
