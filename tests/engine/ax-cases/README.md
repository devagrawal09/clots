# Button and field names: Chromium vs Solid

```sh
CHROMIUM=/path/to/chrome-headless-shell \
  node --conditions=browser tests/engine/chromium-ax.mjs > ax.json
```

Use the installed Notes dependencies and Chromium from the Notes record
setup. Optional arguments are the Notes directory and the AX fixture directory.
The check builds the same RX twice: the existing Solid universal oracle
projects expected `accessibleName` fields, and the existing Notes browser
builder supplies the app for Chromium. The check replays all three Notes
streams and the fixture, then compares the actual CDP Accessibility tree's
role and name for **every** button and input/textarea, in their respective
DOM orders. It also checks pending host requests at each step. The original
Notes recording and visible text fields are unchanged.

Observed with Chromium 161.0.8219.4 and Solid 2.0.6:

| Content/layout | AX name |
|---|---|
| `plan<b>sV</b>isit` | `plansVisit` — no inserted space inside an inline run |
| Adjacent default inline spans | `LeftRight` |
| The same spans as flex items | `Left Right` — even in a horizontal flex row |
| Nested blocks | `Alpha Beta Gamma Delta` |
| `Left<span/>Right` / `Left<div/>Right` | `LeftRight` / `Left Right` — an empty visible block still separates |
| Inline-block followed by inline | `Left Right` |
| Explicit `aria-label` on a button | Wins over the rendered content; a blank label falls back to content |
| Text with an `aria-hidden` inline child | `AB`, omitting the hidden text |
| Label association via `for`/`id` or a wrapping label | `Linked label` / `Wrapped checkbox` |
| Field `aria-label` and a linked label | `Explicit field` — explicit name wins |
| Unlabelled input with placeholder | `Placeholder fallback` |
| Notes row whose flex children are `strong` and `span` | `Weekend plans Visit the market. Bring a basket.` |
| Open Notes editor and controls | `Title`, `Body`, the Pin checkbox names, and the folder and search names |

Chromium collapses runs of HTML whitespace in the name. For a nonblank
explicit `aria-label`, it can retain a single leading/trailing space in CDP
(the fixture checks `" Override label "` literally). Name text is separate
from the raw visible button `text`.

`ax-names.mjs` models the name-from-content boundaries and label fallbacks
used here. Its CSS reader handles display/visibility on simple selectors
and uses CSS layout for flex/grid children; it rejects unsupported display
selectors or conditional display rules. It is not a general CSS cascade or
full AccName implementation. Chromium remains the independent reference.
