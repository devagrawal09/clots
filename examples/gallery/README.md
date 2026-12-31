# Native packaged Gallery

```sh
node scripts/build-app.mjs examples/gallery/app.rx OUT
OUT/app
```

The `image` is a noninteractive native leaf with required
`source: string`, explicit accessible `label: string`, and a checked
`style={{w:120,h:120}}` (numeric dimensions only). Actual positive finite
values select the image; invalid dynamic dimensions publish an explicit
unavailable 120×32 placeholder and a normal later valid change recovers.
No children, DOM/CSS, URL, host file reads, callbacks, animation,
arbitrary styling, or generic media layer. Other app controls select,
resize, relabel or hide the image. The aspect-fit policy is centered
contain using the presented box and current inherited clip; no crop/
object-fit variants. The Gallery itself is hostless. Ordinary typed host apps
can also select packaged image keys, with the same immutable catalog and
retained native image identity. The separate
[hosted image proof](../../tests/native-host-images/check.mjs) tests this
composition; standing-stream combinations remain refused by name.

The app-local `image-assets.json` maps ASCII keys (1–64 characters,
letters/digits/underscore/hyphen) to local relative regular files. Paths
and resolved symlinks must stay under the entry directory. This is a
static build with trusted stable local files, not a race-proof filesystem
sandbox for concurrent path/file mutation. Checked caps are 16
assets, 1 MiB encoded per asset, 2 MiB encoded total, 1,000,000 decoded
pixels and 4,096 chunks per asset. Only the declared immutable bytes
are embedded, sorted by key. The pinned Blood 0.0.25 `image.decode`
validates every asset in a compiled no-window command before a public
build reports success; a malformed asset names its key and the
failed binary is removed. For ordinary typed host apps this validation
runs before mailbox/Host startup, including on the malformed path. `--print` is source-only and does not claim
decoder validation. Literal absent keys refuse at generation; a dynamic
unknown selection produces visible “Image unavailable” and its explicit
AX image label with that suffix, not the previous asset. No network
capability or runtime filesystem path resolution.

A bounded lazy cache owns one uploaded texture per immutable catalog
asset per window, retained across hide/show and released before the
window closes. An explicit release invalidates the released frame and
requires normal Loop recovery before it is routable again. Registry never uses authored paths or labels as texture
IDs. Upload failure prevents acknowledgment of the new frame; the
existing Loop recovery path retries the actual current records without
rerunning the action. No claim about GPU pixels, animation, alpha
rendering, platform accessibility or desktop presentation.

Test commands:
```sh
node --conditions=browser examples/gallery/check-source.mjs
node --conditions=browser examples/gallery/check.mjs --source-only
node --conditions=browser examples/gallery/check.mjs all
node --conditions=browser examples/gallery/check.mjs dimensions
node --conditions=browser examples/gallery/check.mjs release
node --conditions=browser examples/gallery/check.mjs wrong-image
node --conditions=browser examples/gallery/check.mjs cover
node examples/gallery/check-public.mjs
```

The actual independent proof code drives generated App/Loop/Records,
checks real AX packets and routes native input, and receives the actual
upload bytes and ImageInst at Blood's present ABI via a disposable
recording receiver. The workflow checks exact two synthetic P6 RGBA
textures, centered 120×120/180×100 containment, retained image identity,
caption/relabel, unknown dynamic key, eight hide/show cycles and bounded
texture release. Separate cold upload refusal and malformed decoder
arms are independent. Two compiled faults must produce exact semantic
wrong texture/geometry witnesses, not merely compile failure or trap.
Actual native five commands on 730fb42 passed: three workflow/upload/
decoder arms, all seven dimension arms (six authored invalid values and
one direct malformed tape), release and both compiled faults. Raw
SHA-256
`5663135a681f370e70d53062bf53fa4cd1566d4c811f38eeeba29e3a72053399`.
The corrected actual public build on 18c7aa passes good build and
no-window help; a separately built malformed asset fails with
`image decode failed: tall` and the executable is removed. Raw SHA-256
`02db44249035059b31f9ecbdee9e839876ab911190dbab45b7a8addbc3e7da99`.
The recurring public wrapper replays those exact independent operations
and fixture bytes; its combined-gate execution remains pending.
See TEST-PLAN.md for original refusals, red native controls and fixture
hashes. No physical window, GPU pixel read or OS accessibility result.
