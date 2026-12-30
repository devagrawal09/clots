# Cross-cell held dependency composition (T04/H04)

The generated RX fixture has a conditional memo selecting source left
or right. A stages the selector change and waits. B stages a positive
write to exactly one of the old published or new staged branch inputs,
and waits separately. Both ordinary and latest observations are real
text in the attached native Records tree. Independent expected states
are explicitly authored: no second dependency walk or browser oracle.

Six finite histories: old/staged branch input × both reply orders,
plus separate B-only controls for each input. Four joined histories
have six checkpoints each; two B-only histories have four each. Each
of the total 32 checkpoints requires eight expected text values to be
present exactly once, plus actual request argument and membership
checks at lifecycle points. This checks the eight fixed text sites,
not uniqueness of any arbitrary dynamic text graph.

Blood 0.0.25 Linux release receipt: source preflight generated exact
typed save(f64)->Result<f64,str>, with unique forecast.active mutation
target and generated SHA-256
`3f71b3db4528283f8620a63e52e99d745cdbb337a22f9c62615cac30d2bd6371`.
The pinned RX parser required parentheses in action if predicates;
adding them and an ordinary typed Host.save declaration (not invoked
by the manual typed-reply driver) corrected the fixture. Initial
Blood compile refused reuse of moved diagnostic strings after building
the label array; cloning those three test strings fixed the harness.
No contract or expected screen values changed.

**Baseline passed all six histories, 32 checkpoints, 256 label
comparisons.** Ordinary Branch:L, left10/right20/selected10 and both
open flags remain until both waits settle in combined histories,
while latest selects staged right value 20→25→35 where relevant.
An unrelated source publishes 1 while both requests are held.
Final old-input arm publishes Branch:R, left25/right20/selected20;
final new-input arm publishes Branch:R, left10/right35/selected35.
Both done flags become visible together. B-only controls independently
settle left25 or right35 without selector A; the latter keeps memo10.

The exact generated mutant disables the forecast.active staged reader
union. All four old-input and B-only control histories pass, but both
new-input combined arms fail at the one-wait checkpoint:
- A reply first: required Branch:L absent (count 0).
- B reply first: required Right:20 absent (count 0).

These are actual missing expected screen values with one request still
confirmed held, not inferred from timing. The harness outputs the
missing value and count; it does not output the mutant replacement
strings. Both baseline and mutant outer runners exit 0, with semantic
wrong-checkpoint marker required for the mutant.

Run `node tests/native-verify-cross-cell/check.mjs baseline`, then
`node tests/native-verify-cross-cell/check.mjs mutant` using pinned
environment. Drivers call App.click/accept and use explicit successful
typed replies, not worker scheduling or real OS presentation. No
net-zero writes, failure replies, more than two transactions, arbitrary
dependency graphs, exhaustive history or full proof claim. No
production changes. Source mutation occurs only in generated temporary
program.
