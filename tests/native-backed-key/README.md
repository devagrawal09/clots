# Direct-backed keyed owner replacement

Actual typed RX fixture isolates the Kanban same-parent failure without
using the board or its callbacks. The keyed filter/sort delivers source
record aliases, not copied projection rows. A same-key fresh record
replacement updates title and rank and reorders the current rows, but
the retained logical owner and its independent local expansion must
remain within the same parent. A separately captured old source record
must retain its original title and rank; preserving a keyed owner cannot
be accomplished by mutating that old alias. This does not require a
particular physical label-node Handle, but checks the actual owning
instance's authority and local state.

The independent actual native controls start in clean processes:

- same-parent: two fresh same-key records reordered; alias remains old;
  corresponding logical owners retained, A's expansion follows A's key.
- key-change: changing 1 to 4 creates a new owner with no expansion;
  existing B owner unchanged.
- cross-parent: same ID moving to a different loop owner starts fresh;
  unrelated B owner unchanged.
- duplicate: explicit existing projection reconciliation policy is
  first old equal-key occurrence to first new equal-key occurrence,
  consuming each once (no duplicate collapse or shared owner).
  Pinned RX spec does not define a separate duplicate-key ordering rule;
  the test anchors Clots' existing left-to-right projected record matching
  policy rather than introducing an unrelated priority.

The test-only runner builds once and executes each arm independently,
preserving all failures rather than hiding a control behind the first
failure. It reports actual attached native owner and expanded state for
the replacement arms. No product changes and no browser.

```sh
node --conditions=browser tests/native-backed-key/check.mjs --source-only
node --conditions=browser tests/native-backed-key/check.mjs all
```

Actual checked source is green. All native arms remain unmeasured in
this independent fixture until the pinned release build runs.
