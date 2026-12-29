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

The native value/presentation gate is green and registered; the
**separate strict source admission suite remains red** for the observed
unexpected admissions. Do not count its report mode as a pass.

Run `node tests/compiler-styles/source.mjs` for strict admission;
`--report` for an inventory preserving failures. On the pinned source,
17/19 independently authored invalid cases refuse. Two unexpected
admissions:

```rx
export default component App() {
  styleValue = {mystery:1}
  <box style={styleValue}/>
}
```

A second alias of that memo also generates. With a known key alongside
mystery, via a mutable source with a known key, direct literal, or direct
spread, the checker names/refuses mystery. The empty-overlap memo/alias
admission conflicts with docs/engine.md's "name unknown fields in errors"
contract. This is an actual checked source and generation result; native
ignored-field behavior of these rejected-by-contract sources has not been executed. Source code inspection:
frontend/reader/read.ts checks inline record keys and nativeStyle's
contextual ClotsStyle generic, while styles.blood's final match ignores
unknown key IDs. Do not infer the precise admission cause from that alone.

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
