# Independent editor and input publication contracts

The native hostless controls baseline adds literal UTF-8 cluster deletion,
undo/redo and direction checks, independent of the shared grapheme
segmentation routine. Four known cluster byte lengths, both field kinds,
backspace/delete and echo/no-echo give 32 edit histories, with separate
reverse-selection and redo-branch checks. Actual editor value, accessible
value, selection, report payload and revision are observed.

Eight pointer capture histories exercise actual down, an intermediate
publication (including move, removal, disabled/rebound/compatible
replacement and blur), then up. Fresh controls must dispatch the exact
new binding, not a stale one; compatible same-atomic-update replacement
is separately represented. Two parked-editor histories require a committed
absence and reentry to start fresh without stale draft/history, preserving
an unrelated peer's draft.

Pinned Blood 0.0.25 native release: 584 total controls checks, zero wrong
(including existing random tests), 10 documented Mac-only window/real-font
skips. A separate compiled editor mutation restores ordered selection
rather than direction on undo. The same independent literal oracle
reports exactly two wrong results, one in single-line and one in
multi-line backward selection: actual 1:13 versus required 13:1.
The mutation runner requires the actual semantic mismatch, not any
compile or runtime failure.

Normal hostless check.mjs OUT --hostless and separate
check.mjs OUT --hostless --mutant-undo-direction run these cases. The
mutation is made only in the disposable compiled build copy. No actual
platform IME, screen-reader, natural font rendering, all Unicode or
arbitrary pointer histories are proven.
