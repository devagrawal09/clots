## Assignment during preedit

Run `node --conditions=browser tests/engine/preedit/native.mjs` with `BLOOD_BIN`
and `BLOOD_SRC` set. This tests the native contract using simulated input-method
events and a typed reply in the generated app. It is **not a Solid match**.

[Chromium recording: known difference](chromium-known-difference.jsonl)
(Dev's decision, Dec 28, 2026). Frames contain the displayed value, whether the
field still has focus, and setter calls and composition events since the last frame.
To repeat, run `CHROMIUM=/path/to/chromium node --conditions=browser tests/engine/preedit/chromium.mjs`.
This uses the pinned browser runtime, actual setter calls and Chromium's
input-method protocol. It checks both a direct commit after the host reply
and a second composition update followed by a commit.

### Real Mac input method

Build `node --conditions=browser scripts/build-app.mjs tests/engine/preedit/app.rx OUT`.
Use Japanese – Hiragana with Live Conversion off. Start a fresh `OUT/app`
for each button. Click the button **first**, then immediately click at the
end of `Start` in the first field and type `kana` without pressing Return.
Check that `かな` is marked. Keep focus in the field; do not click again.
The background reply arrives after eight seconds, when the caption says `Done`.

| Button | Native at `Done` | Chromium at `Done` |
| --- | --- | --- |
| Different | `Nextかな`, `かな` marked | `Next`, no marked text |
| Same | `Startかな`, `かな` marked | `Startかな`, `かな` marked |
| Sibling | `Startかな`, `かな` marked | `Start`, no marked text |

Then commit `仮名` with the input method. It must occur once at the end, not
replace the base text or append a second copy. Repeat with another preedit
update before committing. Record both the visible marked text and final value.
