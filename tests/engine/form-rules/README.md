# Form rules

Run with `BLOOD_BIN`, `BLOOD_SRC` and `CHROMIUM` set:

```sh
node --conditions=browser tests/engine/form-rules/check.mjs
```

The runner uses the Notes browser builder to compile the authored RX to DOM
with Solid 2.0.6. It records actual Chromium input, clicks and Enter presses
before replaying the same actions through the native window loop. Pass `browser`
to record without building Blood, or `native submit` / `native ownership` to
compare just one case.

- **Submit:** an implicit composite button runs its click before submission,
  including on Enter. The submit handler reads a memo changed by the click.
  A disabled default suppresses Enter rather than falling through to an
  enabled alternate. Canceling a click or disabling the submitter during its
  click also suppresses the default action. Two blocking text inputs with
  no submit button do not submit on Enter.
- **Ownership:** an editable field retains local text until a reactive value
  assignment reruns. Unrelated state changes do not reset the field; changing
  another dynamic attribute on the same field can reset it even when that
  attribute's result is unchanged. Fields with a static or absent `value`
  retain their local edits. A checkbox toggles without a handler, and a
  handler that leaves authored `checked` unchanged need not undo the toggle.
- **`button-types` and `reset-*`:** two callers of a shared wrapper, a named
  constant, a removed type, keyboard activation, click-time type changes and
  named refusals for reset.
- **`legends`:** a component, a conditional and a nested non-direct legend
  compete with a later direct legend while the fieldset changes state.
- **`textarea-children`:** text and expression defaults update only before an
  edit; an explicit `value` takes precedence.
- **`controlled-drafts` and `controlled-same-turn`:** a rejected edit can
  survive its handler, but not a reactive assignment in the same binding
  group. Check both later and same-event assignments, including the caret.
