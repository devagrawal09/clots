# Native static Gallery test-first, source-only
Exact current published 61bc49a27cc61b7eee61e24536de4ee0a8b028a7 treec428e3cfa0e0eec64745771b71542a05c6f918f7 (local combined77 90ab439 treeefaa69f differs only Settings example/docs/gate; actual relevant reader/generator/UI bytes identical). No repo or product writes, no native build/run, no external assets. Actual readPlan+generate on local combined relevant identical source Node --conditions=browser returned RED /synthetic/gallery/app.rx:20: unsupported unsupported native element: image; same app with <text value={label}/> in place of image generated 126372 chars. That is a neighboring source control, never a Gallery pass. C recording receiver below cc -std=c11 -Wall -Wextra -Werror -fsyntax-only green, not linked or used by app yet.
Chosen narrow authored contract: <image source={asset} label={label} style={{w:larger?180:120,h:larger?100:120}}/>. A noninteractive retained native leaf, required explicit accessible label, positive finite numeric width/height and contain only (centered with min scale, including upscaling; no CSS/object-fit, generic media, URLs, dynamic path, arbitrary host pixels, zoom/pan or image callbacks). Source string is a key in packaged immutable app resources. Proposed manifest image-assets.json maps known literal keys to exact relative packaged files; validate at build (reject invalid/escaping paths, missing/malformed/over budget resource, no runtime file/URL fetch). Dynamic unknown key must deterministically refuse/explicit unavailable, not silently keep prior texture. Exact accepted bounds and unavailable policy to specify when implementing; first fixture only 8 pixels per asset and 120x120/180x100 viewport. Use existing pinned Blood image.decode(bytes,caps), not bespoke decoder. Assets self-authored P6 binary (hex below for exact reconstitution, use Buffer.from(hex,'hex'); don't encode literal hex as asset).
Asset SHA256: wide 4x2 P6 red-left/blue-right beb35a9d32b02aaaef8efec8dde37d59f9dc3e64a933189375f799e78abb074c; tall 2x4 P6 green-top/yellow-bottom c0fa2c44488bc34e8c8043d2d69b15cec2ae58498db336ba7f07fede89f1559f. Independent expected decoded RGBA8 SHA256 wide 1ce4848a6b477a62f8e34c2c903f74c8dc4796eea436f629f9da46819bd2fa87; tall 5f2b3fcbfcc128f5785f1361b550834ff1aedd6b72a065a1babbcd29dd7d22f3. Explicit straight-alpha opaque colors; exact bytes hardcoded separately in C receiver.
Native proof oracle (not measured):
- Actual generated App+Loop on synthetic constraints 400x600, host numeric 0xf000000000000010 in test-only receiver. Start, positive Loop.turn Ok and revision; derive actual leaf's viewport via w.p.resolve_geometry(w.r,w.layout,leaf) (existing tests/ui/geometry_contract.blood pattern). Verify independent width/height 120x120. Actual layout relative transform local viewport origin X,Y; frame contains EXACT one ImageInst with width120,height60 and x=X,y=Y+30 for wide, UV [0,0,1,1]. Actual receiver reports texture kind1 (exact dimensions+RGBA), nonzero ID, no unknown/bad. Actual native accessibility output (w.ax.full() or existing native-elements AX packet helper, role Image and name exact, not Surface/Embed or inferred neighboring label); actual leaf Handle captured.
- Actual keyboard Tab/Enter/Space focus on Next (non-image tab order), click next. After committed frame assert same leaf Handle and label "Green and yellow vertical bars" (actual AX same node identity), focus remains on activated button, one ImageInst x=X+30,y=Y,width60,height120, UV same, receiver actual texture kind2 and its current ID resolves live (same reused upload ID allowed with correct changed content; no numeric ID assumption). No host direct fake frame injections. Previous restores exact wide texture+geometry; same handle. Unrelated caption changes only caption, relabel changes AX label but not texture or geometry; same handle. If no frame was needed after no-op, inspect last accepted actual frame rather than asserting extra calls.
- Resize on wide to 180x100 -> origin x=X,y=Y+5,width180,height90. Switch tall -> x=X+65,y=Y,width50,height100. Independent min scale arithmetic, not invoking implementation's contain helper. Same leaf, if clipped include actual inline clip or indexed inherited clip from w.fb.clips; UV not cropped or rescaled. Separate optional clipped scroll sibling fixture after first core passes, not mandatory to add new pan API.
- Hide image via actual activation: after committed frame leaf absent from retained records and AX, actual receiver image_count==0 and no stale texture instance. Re-show new Handle slot/generation, correct texture+geometry, old button focus valid; 8 alternating selections/hides/shows prove no extra image draw rows. Upload receiver tracks actual current/peak live count <=2; allow eager/lazy immutable app-lifetime registry or per-leaf release/reupload, don't assert exact upload count or ID. Ensure no draw refers unknown/released ID; if app uses window-owned destruction, actual standard window close ownership evidence separate; direct Loop proof doesn't establish native GPU release. No release per hidden leaf required if cache intentionally bounded.
- Failed texture upload control: receiver fail_once returns actual ABI failure0 for next new texture; only if actual call occurs assert no accepted healthy image referring stale/no texture, explicit failure/refusal or recoverable state per selected contract. A cached case with no upload is not failure exposure; fresh process and cold B arm. Malformed, unknown, escaping path and oversized fixture fail at real packaging/admission with named cause, no fake text.
- Mutants on one actual production source seam each in disposable copies AFTER implementation: (1) choose previous/wrong asset on selection change but keep correct label. Same native oracle requires reader frame actual kind2 and known current ID, catches actual wrong-source rather than absence/compile. (2) contain uses max(scaleX,scaleY), oracle exact rect detects wide240x120 and/or tall120x240 in 120x120, not just crash. Require actual reached checkpoint then exact wrong field. Do not alter expected oracle/asset bytes. Optional third mutate release/registry (if measured ownership contract) and catch peak/invalid ID. Preserve excluded surfaces and failures.
Recording receiver integration: pinned Blood host/abi.blood WindowHost.image(host,id,rgba,w,h)->u64 and release_image; pinned gpu/abi.blood ImageInst 64-byte ABI. Existing tests/ui/check.mjs deliberately redirects only specific FFI symbols in a disposable Blood workspace to authored host.c, leaving production runtime untouched. Follow exact pattern: package FFI symbol list ui_gallery_*, append this C receiver, redirect blood_ui_image, blood_ui_image_release, blood_ui_present_frame, blood_ui_capabilities only in copied pinned package. Provide ui.WindowHost and test extern service GalleryHost {fn metric(n:u32)->u64 = "ui_gallery_metric"; fn geometry(n:u32)->f32 = "ui_gallery_geometry"; fn fail_once()->u64 = "ui_gallery_fail_once"}. Receiver metrics 0 live,1 peak,2 uploads,3 releases,4 frames,5 image count,6 last referenced kind (1 wide,2 tall,0 unknown),7 last ID,8 invalid call/ref count,9 failed uploads,10 flags; geometry indices 0–3 rect,4–7 inline clip,8–11 UV. Capture actual Blood-generated upload bytes and selected ImageInst at actual present boundary, no renderer or guessed pixel read. Test AX logical packet separately, no fake OS accessibility. This receiver returns success for safe unknown-color upload so oracle catches wrong data as semantic mismatch. Native headless GPU/pixel read unmeasured unless real supported Blood offscreen surface; current Linux known unsupported.
The exact app, manifest, two binary assets and native recording receiver are stored alongside this note.

## Staging receipts

Run the test-first source check:

```sh
node --conditions=browser examples/gallery/check-source.mjs
cc -std=c11 -Wall -Wextra -Werror -fsyntax-only examples/gallery/check-image-host.c
```

Both exit 0. The source check proves named refusal and the adjacent
text-only source control, not native image support; it also independently
checks the P6 header, eight pixels and expected opaque RGBA digest. No
Blood build or decoder/host call has run yet. C receiver syntax initially
failed on GCC's `-Werror=misleading-indentation` at the single-line
`find()` loop followed by `return 0`; explicit braces and a newline
resolve that warning without changing receiver behavior. Keep this
historical compile-only receipt separate from any future native proof.

## Implemented source stage (native proof pending)

Replayed the historical source refusal on the exact drag tree before
changing product code. The first source implementation generated the
actual Gallery. Added a separate Unknown image button to exercise the
explicit dynamic-unavailable policy, retaining all original fixture
bytes and workflow checks. Narrowed this slice to hostless apps and
two numeric style fields; runtime tape preflight rejects nonpositive
or nonfinite dimensions. Public nonprint build invokes the executable's
no-window actual pinned decoder validation; this and runtime texture
behavior have not yet executed. The pinned source explicitly supports
P6 in pkg/image/probe.blood, pkg/image/decode.blood and
pkg/image/ppm.blood; no private decoder or third-party format conversion.
The source-only tests exercise the manifest paths, byte/count bounds,
literal missing key, typed properties and neighboring text control.
The initial strict TypeScript registry diagnostic was corrected by
typing the entry table as Record<string, ElementSpec> rather than
allowing an inferred heterogeneous object union to acquire optional
undefined properties. No casts. Strict TypeScript then passed.

Native workflow, cold upload failure/recover, named malformed decoder,
wrong-asset and cover-scale mutation runners are now authored as actual
compiled proof/receiver source, not measured yet. No clipping-scroll
image-specific arm or alpha/animated/GPU/OS window measurement yet.

## Supplemental independent test-first dimension and texture-lifetime controls

The original Gallery source/manifest and runtime are unchanged in this
test-only follow-up. `dimensions.rx` deliberately drives the actual
checked dynamic numeric style through six separate fresh-process
negative/zero/f64-to-f32 overflow width or height arms. The pinned RX
parser refused scientific notation `1e100`, so the overflow case uses
four ordinary supported 10,000,000,000 factors (finite f64, outside
finite f32 range); actual checked generation succeeds. Each invalid
action also selects the previously cold tall asset. The intended
authored contract is a normal committed, explicitly unavailable image
placeholder with positive bounded geometry, exact unavailable visible
and AX text, no image instance/no extra upload, and an ordinary next
Valid again action that restores tall and same retained image owner.
No silent normalization into actual image dimensions. The distinct
low-level malformed direct presentation tape must instead atomically
refuse without advancing App or Records. Simply rejecting an authored
invalid tape would be unsafe: actual App.dispatch requires its own
revision equal to Records revision, so an App that has already emitted
a newer invalid tape cannot route the old visible button again.

A separate texture-release test observes whether release actually leaves
the old frame marked ready with a released image ID in its buffer,
and then records actual refresh result, presented texture IDs and
receiver validity. Its proposed public reuse contract is not-ready and
no released image buffer until explicit same-host recover; after a
second release the existing recovery path is also exercised on a second
synthetic receiver host, with distinct uploaded IDs and exact owner
checks. This separates a readiness/buffer authority issue from evidence
of a stale image actually reaching the host. If the eventual contract
instead explicitly makes this internal operation terminal-only, report
reuse unsupported rather than inventing generalized host transfer.

The C receiver now checks texture owner host for uploads/release/present
and records actual inline or indexed ClipRect geometry (pinned two
float4, 32-byte ABI). The original workflow asserts actual inherited
clip rectangle and indexed flag; this is not a clipped-scroll scene or
a pixel claim. No production edits. Native independent arms pending:

```sh
node --conditions=browser examples/gallery/check.mjs --source-only
node --conditions=browser examples/gallery/check.mjs dimensions
node --conditions=browser examples/gallery/check.mjs release
```

Run original actual baseline first if not already measured. Dimensions
runner continues fresh subprocess arms after semantic trap101, retaining
the exact wrong-image or authored-turn rejection diagnostics. Compile,
signal or timeout failure is not a semantic result.

## Actual focused receipts

The original compiled workflow (01cc3db, tree be5b8b87) passed exact
two P6 images, hide/show, AX/geometry, cold upload refusal/recover and
malformed decoder. Raw SHA-256
`7dadb032fa5fd7ea73b5bf17aa728a11f631bd4d0ff639ccc1321976be50f044`.
Two compiler-only corrections (decode catch attachment and branch byte
slice type) were required before this run; the later supplemental
receiver getter was a test-only correction. The actual supplemental
7e5e947 (tree fe045e46) was red in six distinct authored dimensions:
negative/overflow width silently selected tall 60×120, negative/
overflow height tall 16×32, all with two uploads. Zero width/height
rejected an authored tape, leaving App revision2 versus Records1.
The direct malformed tape passed and recovered. Release left ready=true
and old buffer referencing released id1. The actual subsequent refresh
did upload a fresh id2 with bad=0; no stale presentation was witnessed.
Raw SHA-256
`8c3e91f76bb22c7b2836d2f905c6a46308075baedec03fb3480390f116522b5e`.

General solution 730fb42 (tree cc7c6dc3): validate authored dimensions
before ordinary style normalization, use explicit 120×32 unavailable
placeholder/asset0, keep App and Records revisions aligned, preserve
direct malformed Tape Invalid; retire the released image frame and
recover the existing Records against fresh actual resources. The
unchanged independent oracle now passes all seven dimension arms,
actual same/other synthetic host recovery and all three workflow/
upload/decoder arms. Both separately compiled exact faults still fail
their intended semantic assertions: wrong selected texture expected2
got1; cover rather than contain expected120×60 got240×120. Each fault
runner exits0 after the precise trap101 witness, not an arbitrary crash.
Raw combined five-command SHA-256
`5663135a681f370e70d53062bf53fa4cd1566d4c811f38eeeba29e3a72053399`.

The original public command separately failed native compile at the
window loop's use-after-move defer, with no decoder execution
(raw SHA-256
`5c2729d4d75a033cb1814c68c483f2c962b7d1156ca86c1813d02ff1f9277b0c`).
The small actual 18c7aa (tree 0ad6c077) ownership correction uses the
existing resize cell before first upload and restores the owned live
state on each scoped event exit, releasing that retained state before
host close. Public valid build and no-window binary help both exit0;
bad build compiles, actual pinned decoder names tall, then exits1 with
no binary remaining. The exact corrupted bytes are "not an image\n"
(SHA-256 c04bee9d659201c6647cbc29f7c2e1556b8370c54f4a50a32d84ceab2fddf6cd).
Raw SHA-256
`02db44249035059b31f9ecbdee9e839876ab911190dbab45b7a8addbc3e7da99`.
The independently repeatable public wrapper uses the same fixture
and operations. A source-only runner check passed; the new wrapper's
combined execution is pending. No real platform surface or pixels.
