# Native modal scope

The authored, narrow native surface is a sole full-viewport root stack with one
conditionally attached dialog declaration. The initial stack accepts omitted
style or exactly literal `{w:"fill",h:"fill"}`. For example:

```rx
export default component App(){
  source open:=false
  <stack style={{w:"fill",h:"fill"}}>
    <box style={{w:"fill",h:"fill"}}>
      <button label="Open" onActivate={()=>{open:=true}}/>
    </box>
    {if open{
      <dialog label="Confirmation" onDismiss={()=>{open:=false}}>
        <box style={{w:220,pad:8}}>
          <button label="Cancel" onActivate={()=>{open:=false}}/>
        </box>
      </dialog>
    }}
  </stack>
}
```

The conditional lifetime root is the centered full-size modal barrier; the
ordinary app remains mounted behind it. Dismissal is an explicit callback
for unmodified Escape (an active drag/IME can consume Escape first). Backdrop
click has no implicit action. Nested/parallel/static unsupported placement,
additional stack style, portals, arbitrary pointer/shortcut APIs, and generic
CSS overlays stay outside this contract. The dialog uses the native Dialog
role. Only the attached explicit modal subtree has active input and AX
authority; an ordinary low-level paint tier/blocker is still only geometry.

On scope entry an existing grip/drag retires, previous exact focus authority
is retained for possible restoration, and the first displayed eligible modal
control receives focus, if present. Tab uses existing logical reveal and
wrap behavior, constrained to the modal. Close restores the exact still-live,
eligible, currently displayed prior control only; it must not adopt a matching
replacement or unrelated peer. If no displayed eligible control exists at
entry, focus is empty and Tab may reveal a logical eligible control. Scope changes cancel an unaccepted editor composition before old authority can
produce a late edit. The native retained composition proof does not establish
physical platform window, paint or compositor IME behavior.

Actual historical raw geometry-only proof accepted a current revision
background binding while physical picking excluded it. That primitive does
not set `Spec.modal` and is deliberately unchanged. The additional low-level
explicit scope proof checks positive rejection of the same authority and
atomic rejection of second attached or parked modal tapes. The mutation removes
only the central modal binding authority guard, requires actual native
false-to-true witness, and cannot pass on a compilation failure or timeout.

Focused native verification commands:

```sh
node --conditions=browser tests/native-dialog-contract/check.mjs all
node --conditions=browser tests/native-dialog-contract/check-scope.mjs baseline
node --conditions=browser tests/native-dialog-contract/check-scope.mjs mutation
node --conditions=browser tests/native-dialog-contract/check-catalog.mjs
node --conditions=browser tests/native-dialog-contract/check-ime.mjs
node --conditions=browser tests/native-dialog-contract/check-ime.mjs --mutation
```

The grouped `all` command additionally runs the existing source-only and raw
geometry-only characterization (both still individually available). The five
authored arms retain their independent test-first fixtures/oracles. On the
geometry/catalog correction edf2937 all five pass: actual 440×560 backdrop
and centered 200×160 panel at (120,200), physical backdrop no action,
active AX scope, Tab wrapping, exact opener restoration and two retirement
arms. Scope atomic baseline, exact binding-guard omission and retained
Catalog disagreement pass independently. On 614849d both actual synthetic
native composition arms (late choice and interrupted mark) pass, no stale
edit emitted; removing the exact scope cancellation makes both emit a
rejected event and display a wrong local/AX suffix while model remains
unchanged, caught by the compiled mutant oracle. No OS IME/paint claim.
Raw SHA-256 receipts and verification scope: [verification](../../docs/verification.md).

The original source-admission red remains in its historical test-only commit;
source-only on the implementation now checks enabled names, checked callback,
and refused placements, not runtime success.
