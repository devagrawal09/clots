# Native Settings: inline restore confirmation

This small hostless native RX example models display name and alerts
drafts, trimmed length validation, explicit save/discard, and an inline
restore confirmation. Writes is an application-domain counter, not a
filesystem persistence claim.

```sh
node scripts/build-app.mjs examples/settings/app.rx OUT
OUT/app
node --conditions=browser examples/settings/check.mjs --source-only
node --conditions=browser examples/settings/check.mjs
```

The independent native proof is staged for the generated App and actual
Loop/Records, without browser events:

- Start Home/false/Writes0. Use Tab, edit invalid " x ", Enter must not
  submit, Tab/Space toggles Alerts, Tab skips Save to Discard. Attempt
  actual disabled Save before Enter on Discard. Discard restores the
  committed values; focus cannot retain authority on disabled control.
- Edit "  Kitchen  ", Tab/Space sets alerts, Tab/Enter on valid Save.
  Expect committed and normalized draft Kitchen/true/Writes1 and
  disabled Save/Discard; old Save focus cannot remain.
- Edit Office/false, Enter on Restore defaults. The inline group is
  present and the background controls remain attached but disabled by
  their ancestor. Tab, Shift-Tab and Tab traverse the two choices in
  actual native order. Cancel removes the group and preserves the
  unsaved draft and saved values. A delayed actual retired Confirm
  activation is rejected.
- Reopen: both choice handles differ by generation/lifetime. Attempt
  actual focus on disabled background field and Save activation. Neither
  can obtain model authority. Explicit keyboard selection and Enter on
  Confirm restores Home/false/Writes2 once; delayed actual retired
  Cancel activation is rejected. Subsequent Tab and Enter demonstrate
  ordinary field navigation without a hidden submission.

This is intentionally an inline confirmation with disabled background,
not a modal or focus trap. Native route repair is checked at transitions,
not inferred from rendering. No app-authored autofocus, focus return,
Escape handling, ref or shortcut is claimed. Source controls refuse malformed and orphan dialogs, the generic modal
attribute, autoFocus/ref/shortcut/keydown/form by name and admit the
actual native inline controls. The separate checked root-stack dialog
contract does not change this intentionally inline example.

The source admission and actual native release proof passed on the pinned
compiler: all required validation, draft, keyboard, disabled-focus and
retired-activation checks above ran to exit 0. The first release attempt
refused the test's use of Blood string concatenation; only its three
expected-label expressions were corrected to interpolation/explicit
strings, preserving the exact expectations. Raw SHA-256:
`9e9a1e3af0c5906e13e24f53d95c1a0c3bc01b93cadd017fb4fa73bf9b4f2e32`
(compile-only failure) and
`399c21f081eb54eee3ebe82accd04c27cef076303429203842d563181b1313e3`
(actual native pass). A separate actual public `scripts/build-app.mjs`
build and `app check --help` in a fresh isolated home both exited 0;
SHA-256 `72011d31a43e53829be7a0f19dfe2b724349819961d0b7413d0b334b61bba1a2`.
No real OS window, focus trapping, authored modal, persistence, or paint
was measured.
