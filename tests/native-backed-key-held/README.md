# Prepared string-key row through a held replacement

One independent composition closes the prepared-owner/GC gap in the
keyed row matching change. A real action writes the first row, then
awaits a typed host answer. The new owner is not yet published.
Change an unrelated seed and pulse through actual committed native
turns; these drive the normal render and heap collection while the
prepared row remains hidden. A functional write to the held source
replaces the record under the same string key. Another unrelated
commit occurs before the original answer is offered.

The requested title is visible via explicit latest reads, but the row
remains absent; the same actual request ID is retained. Upon its actual
typed completion, the row must show the current "Second" title and
the birth snapshot 1 (not the later seed 2), and its local action must
operate once against the current displayed title. This catches lost
prepared owner/state, corrupted capture/key lifetime, or an erroneous
early publication, without trying to measure memory use or private
collector internals. It does not exhaust arbitrary held histories.

Run `node --conditions=browser tests/native-backed-key-held/check.mjs`.
The checked source and exact Host signature pass. Initial authored
draft was correctly refused for a snapshot initializer without peek
and for await embedded in an imperative assignment; corrected to
explicit peek and a let await followed by assignment. Native remains
unmeasured until release validation. No production changes.
