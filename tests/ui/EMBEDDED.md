# UI package embedded Blood test declarations

Run `node tests/ui/check-embedded.mjs` with pinned Blood setup. It builds
an isolated workspace using the pinned std/pkg and actual Clots UI
package. The first command lists selected declarations and deliberately
does not execute them; the second executes native release tests
(`--release --engine native --timeout 60 --show-output`, verdict cache
disabled). The runner has an outer 10-minute execution bound and requires
successful process exit.

Linux, Blood 0.0.25 receipt:
- List: listed=19, picked=19, executed=0, passed=0, failed=0, skipped=0,
  refused=0.
- Execute: picked=19, executed=19, passed=19, failed=0, skipped=0,
  refused=0. Native release runner exit 0.

The listed tests cover direct activation/keyboard controls, explicit
names, disabled ancestor, field/preedit/late updates, focus/ref
hide/cover/remount and following event chains, read-only selection,
random row moves and edits, theme focus and frame-channel delivery.

**Native compiler does not imply real OS window coverage.** This build
reported `ui linux: built without Wayland/XCB/xkbcommon headers; native
window host unavailable`. In particular, `ui/loop.blood:395` verifies
failure/unsupported output-channel handling using the missing receiver,
but the additional `if sh.is_open()` real headless Window branch (and
its Mac-only cursor sub-branch) is not established by this Linux receipt.
The test runner reports zero skipped *declarations*, not that all
conditional host branches ran. Existing offscreen/OS host tests remain
separate. No product changes, no new software, no browser or performance
claims. This executes existing tests, rather than introducing independent
oracles or new mutants.
