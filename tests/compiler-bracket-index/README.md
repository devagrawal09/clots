# Checked bracket access

Run `node --conditions=browser tests/compiler-bracket-index/check.mjs`.
This uses actual RX checked projection and generation, not a browser.
The original actual strict gate failed immediately because an ordinary
list index checked as number, not optional(number). The only production
policy edit enables TypeScript's noUncheckedIndexedAccess in the
authored RX projection, not in Clots' implementation compiler settings.
Potentially missing list/string accesses become optional; in-range
literal tuple positions keep their precise type. The record broad-key
unknown rule still applies.

The actual 36-case source gate checks 19 admissions/17 refusals,
including direct/typed calls, coalescing, supported equality guards,
tuple and dynamic tuple, list callback and iteration, static and
dynamic record, optional chain, and guarded nested write. Numeric
bounds checks alone are not treated as narrowing. Bare indexed
assignments still check the slot type; this is not a proof of all
possible mutation behavior.

On the official Todo, the original unguarded indexed descendant write
is actually refused. Its existence guard keeps the same ordinary
record update rather than replacing rows. The tracked generated
Blood is reproduced byte-for-byte from the actual guarded source.
The guarded official Todo native headless toggle/remove check now
passed on Blood 0.0.25. Native bracket guard fixture also passed 40/40
expected text checks at five commits. No source-only result is counted
as a native pass.

A physical before/after generation census covered 25 pre-existing
admitted app entries (23 test app files and Todo/Tracker). Host
signatures were identical for all 25. The generated program was
byte-identical for 24; the only changed program was the explicitly
guarded official Todo, whose checked generated source was reproduced
exactly. The old diagnostic and new bracket fixture are separate from
that paired census. This is generated-content evidence, not a claim
that all apps were executed natively.
