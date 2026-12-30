# Typed native style verification

Blood 0.0.25 Linux native release execution: original **240/240**
assertion groups (24 each across 10 vectors) held with zero mismatches.
The individually compiled checked opacity mutant failed exactly the
measurement opacity group at vector 8 and the runner confirmed actual
0.5 on both palettes (rather than expected 1). No other failures;
both executables and the runner exit 0 because the intended mutant
failure is required. Present call counts: 11,1,1,1,1,1,3,4,4,3 in both.
The first build's test-only helper was rejected for passing a borrowed
diagnostic string to Vec.push; cloning that string corrected the
harness, with no changed expectations or production edits.

The native value/presentation gate and strict source admission suite
are both registered in the default native check. Run
`node tests/compiler-styles/source.mjs` for strict admission; `--report`
is inventory-only and does not establish an admission pass.

The original admission bug reproduced on the product baseline:
17/24 invalid cases were refused, and six positive controls were
admitted. In particular, these seven shapes were incorrectly admitted:
an unknown-only memo, its alias, a spread without known keys, a conditional
with an unknown-only branch, two different unknown-only branches, a
multi-hop alias, and a spread memo alias. Both explicit open-index type
probes also refused on baseline through the existing generic check.

The general rule is: every statically known top-level property of every
alternative of a checked native style argument must be an admitted
style field. The original argument type retains the unknown key even
when the all-optional nativeStyle generic constraint falls back to
ClotsStyle. Inspect alternatives individually, not shared union keys.
The reader's final validation stage now names each unknown key, without
changing memo inference or native style evaluation. This is a static
shape contract, not a claim about properties erased by an explicit
type annotation or nested records' structural extra fields. The two
open string-index shapes still refuse by the pre-existing generic type
check, not a new index-signature policy.

On the fixed source, strict generation checked 26/26 refusals (including
both distinct keys from the union) and 6/6 positive controls. The full
native fixture and the actual opacity mutant generate byte-identical
Blood to their baseline generation.

The positive fixture and actual checked source mutant both generate.
Run `node tests/compiler-styles/check.mjs` after the pinned Blood setup
for native releases. It keeps a headless native Loop through ten input
vectors, applies the real App-generated Tape, observes ordered Present
calls (counts logged but not stipulated), asserts independent expected
semantic fields of retained native Presentation and Node and checks
actual solved child geometry, not a second execution of native_style.

## Contract and bounds

| Area | Independent expected contract | Source seam |
|---|---|---|
| missing/negative/NaN/±infinite/finite f64 overflowing f32 | unset measurement, restore widget defaults, no numeric 0 substitution for absent width/height/opacity; padding unset has distinct presence | docs/engine.md Styling table; generator/engine/styles.blood native_style; Blood Box/Style defaults |
| authored zero / 0.5 / 2 points | zero and finite nonnegative points admitted, including real fixed zero; opacity clamps 2 to 1, both palettes; zero is not missing | same |
| optional whole style | missing style restores omitted-property defaults, present opacity 0 then restores | same |
| out-of-range list read specifically in style | docs explicitly promise missing optional style value leaves property unset; no inference about general bracket-read type policy | docs/engine.md optional style row |
| width/height vocabulary, gap and min/max | public Box sizes, actual presentation default Fill/Hug on styled text, fixed 180/32 on styled controls, invalid measurement leaves these defaults | generator/engine/generate.mjs Presentation defaults |
| edge padding | valid all four points preserved; scalar padding present even when zero | style table and Blood Insets |
| static style shape/memo | immutable shape preserves vocabulary, end alignment, even spacing, bold font, both palette colors, copied theme record retains RGB and overridden alpha, explicit valid linear RGBA | frontend/reader/read.ts NATIVE_STYLE and preserveStyle; styles.mjs/stylePrelude; styles.blood native_style |
| dynamic direction and scroll | fixed 100x80 parent, children 20x10, 4pt padding and 6pt gap: row at (4,4)/(30,4), column (4,4)/(4,20); public actual Scroll kind | docs direction/scroll rows |
| wrong style vocabulary/type/key/shape | named refusal at actual reader/generator, not custom regex admission rules | read.ts native style types/invalidStyleWords |

Mutation: the source changes only the style expression on vector 8
(opacity 2 maps to 0.5 instead of clamped 1). Native executable must show
exactly the opacity mismatch at that vector, with the actual 0.5 value
in both palettes, and no other failures. It receives the same expected
checks as the original. No patched product or manufactured output.

Ambiguous boundaries not asserted: invalid members of nested pad/color
records (source normalizes individual invalid channel/point numerics to
zero; docs describe invalid measurements leaving the property unset but
do not specify partial nested record presence), overflow on arbitrary
non-style values, unset vs explicit font face introspection, native theme
change dispatch, paint pixels, exact Present command suppression counts,
full justify/align geometry spectrum and hidden/scroll accessibility.
The geometry assertions use exact integral points and avoid font/paint
measurements. Both theme palettes are compared to the pinned Blood public
palette (not Clots' own color conversion). No browser reference or speed
claim.

RX parser rejects exponent literal spelling `1e40`; the equivalent
finite decimal literal is used to test f32 overflow. That initial source
attempt is not a native style failure.
