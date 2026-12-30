# Guarded native bracket reads

Run `node --conditions=browser tests/compiler-bracket-index-native/check.mjs`
with the pinned Blood toolchain. The `--source-only` option checks
and generates the exact app without a native build; it is not a native
pass. The actual native test requires forty exact attached text values
at five completed checkpoints: in-range, out-of-range, back in-range,
shorten list and word without changing index, restore. It checks
ordinary optional reads, guarded numeric/string operations, coalesced
defaults and exact tuple values via ordinary native Loop button
events. No hidden heap assumptions or browser involvement.
Actual Blood 0.0.25 Linux release built first attempt and passed
**40/40** exact attached-text checks at five commits. In-range and
restored list/string are 20 and b (typed guards 23 and B);
out-of-range and shortened (without changing the index) show undefined
with number guard -9/string guard none and coalesced -1/fallback.
Exact tuple values 4 and X remain present. Native terminal
NATIVE_BRACKET_GUARDS_OK, runner exit 0. Actual guarded official Todo
toggle/remove native headless check also passed. No broader
unchecked-read or arbitrary write claim.
