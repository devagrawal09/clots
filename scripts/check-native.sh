#!/bin/sh
# Native contract gate. Only the temporary directory created here is removed.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT HUP INT TERM
(cd frontend && node_modules/.bin/tsc --noEmit --types node --strict --skipLibCheck --allowImportingTsExtensions --target es2022 --module nodenext reader/read.ts reader/infer.ts)
node tests/native-elements/admission.mjs
node tests/native-elements/check.mjs
node tests/native-elements/check.mjs todo
node tests/native-elements/check.mjs pending-effects
node examples/tracker/check.mjs "$out/tracker"
node tests/ui/check.mjs "$out/ui"
node tests/controls/check.mjs "$out/controls" --hostless
node tests/native-mailbox/check.mjs
node tests/native-disk/check.mjs
node tests/native-verify/check.mjs
node tests/native-value-laws/check.mjs
node tests/compiler-contract/check.mjs
node tests/native-verify-actions/check.mjs
node tests/ui/verify-mutants.mjs
node tests/native-verify-join/check.mjs
node tests/tooling-contract/check.mjs
node tests/compiler-values/check.mjs
node tests/native-verify-memo/check.mjs
node tests/native-host-abi/check.mjs
node tests/native-host-abi/check.mjs --mutant
node tests/compiler-admission/check.mjs
node --conditions=browser tests/compiler-record-index/check.mjs
node --conditions=browser tests/compiler-record-index-native/check.mjs
node --conditions=browser tests/compiler-bracket-index/check.mjs
node --conditions=browser tests/compiler-bracket-index-native/check.mjs
node --conditions=browser tests/compiler-operations/check.mjs "$out/operations"
node tests/native-disk/check.mjs --mutant-save-clock
node tests/controls/check.mjs "$out/controls-direction-mutant" --hostless --mutant-undo-direction
node tests/compiler-styles/source.mjs
node tests/compiler-styles/check.mjs
node tests/native-heap-edges/check.mjs
node tests/native-verify-owners/check.mjs
node tests/native-verify-effects/check.mjs
node --conditions=browser tests/native-verify-app-roots/check.mjs
node tests/native-verify-writes/check.mjs
node tests/native-verify/check-histories.mjs
node tests/ui/check-embedded.mjs
node tests/native-verify-optimistic/check.mjs
node tests/native-verify-boundaries/check.mjs inner
node tests/native-verify-boundaries/check.mjs outer
node tests/native-verify-boundaries/check.mjs mutant
node tests/native-verify-frame/check.mjs baseline
node tests/native-verify-frame/check.mjs mutant
node tests/native-verify-retired-action/check.mjs
node tests/native-verify-cross-cell/check.mjs baseline
node tests/native-verify-cross-cell/check.mjs mutant
node tests/native-stream-transport/check.mjs
# Standing stream App semantics, typed worker and actual fault witnesses.
node --conditions=browser tests/native-standing-stream/source.mjs
node --conditions=browser tests/native-standing-stream/check.mjs baseline
node --conditions=browser tests/native-standing-stream/check.mjs mutant
node --conditions=browser tests/native-stream-worker/check.mjs baseline
node --conditions=browser tests/native-stream-worker/check.mjs mutant
node --conditions=browser tests/native-stream-worker/check.mjs shutdown
node --conditions=browser tests/native-stream-worker/check.mjs shutdown-mutant
# Public source entry and OpenCode 2.7 wire+native integration.
node --conditions=browser tests/native-stream-cli/check.mjs --enabled
node --conditions=browser examples/opencode/check-source.mjs
node examples/opencode/check-fake.mjs
node --conditions=browser examples/opencode/check-reducer.mjs
node --conditions=browser examples/opencode/build-loopback.mjs all
# Actual public native command in both capability modes; no window is opened.
node tests/native-stream-cli/check-build.mjs local
node tests/native-stream-cli/check-build.mjs network
# Independent OpenCode two-origin scope and both ordering proofs; no external server.
node examples/opencode/check-uncertainty-fake.mjs
node --conditions=browser examples/opencode/build-uncertainty.mjs all
# Seeded fold and one-level flatMap: real Invoice workflow and exact fault.
node --conditions=browser tests/native-collections/check.mjs
node --conditions=browser tests/native-collections/fold-proof.mjs baseline
node --conditions=browser tests/native-collections/fold-proof.mjs mutant
# Native Notes and ordinary public hosted startup, isolated homes.
node --conditions=browser examples/notes/check.mjs
node tests/native-stream-cli/check-build.mjs notes
# Actual pending origin command authority, two independently gated native arms.
node --conditions=browser examples/opencode/build-pending-origin.mjs all
# Explicit checked keyed owner reconciliation, backed-input rearm and actual faults.
node --conditions=browser tests/native-backed-key/check.mjs all
node --conditions=browser tests/native-backed-key-question/check.mjs
node --conditions=browser tests/native-backed-key/mutants.mjs owner
node --conditions=browser tests/native-backed-key/mutants.mjs question
node --conditions=browser tests/native-backed-key-held/check.mjs
node --conditions=browser examples/kanban/check.mjs
# Native inline preferences validation and retired-control checks.
node --conditions=browser examples/settings/check.mjs

# Dedicated native drag authority and compiled gesture-consumption fault.
node --conditions=browser tests/native-drag-contract/check.mjs all
node --conditions=browser tests/native-drag-contract/mutants.mjs

# Native packaged image source, actual ABI/AX, dimension and texture lifetime,
# exact compiled resource/contain faults, and real public decoder validation.
node --conditions=browser examples/gallery/check-source.mjs
node --conditions=browser examples/gallery/check.mjs all
node --conditions=browser examples/gallery/check.mjs dimensions
node --conditions=browser examples/gallery/check.mjs release
node --conditions=browser examples/gallery/check.mjs wrong-image
node --conditions=browser examples/gallery/check.mjs cover
node examples/gallery/check-public.mjs

# Explicit native modal scope: source/geometry-only and five authored cases,
# atomic retained Catalog/authority and both compiled semantic faults.
node --conditions=browser tests/native-dialog-contract/check.mjs all
node --conditions=browser tests/native-dialog-contract/check-scope.mjs baseline
node --conditions=browser tests/native-dialog-contract/check-scope.mjs mutation
node --conditions=browser tests/native-dialog-contract/check-catalog.mjs
node --conditions=browser tests/native-dialog-contract/check-ime.mjs
node --conditions=browser tests/native-dialog-contract/check-ime.mjs --mutation

# OpenCode launch-scoped Basic authentication, independent finite/SSE faults,
# bounded configuration and real native authenticated command/reconnection.
node --conditions=browser examples/opencode/build-auth.mjs all
node --conditions=browser examples/opencode/build-auth.mjs extras
node --conditions=browser examples/opencode/build-auth.mjs mutant-finite
node --conditions=browser examples/opencode/build-auth.mjs mutant-stream

# Explicit bounded older history with actual held replies and overlap fault.
node --conditions=browser examples/opencode/build-pagination.mjs all
node --conditions=browser examples/opencode/build-pagination.mjs mutant-overlap

# Typed tool history and live terminal previews; exact compiled preview-loss fault.
node --conditions=browser examples/opencode/build-tools.mjs all
node --conditions=browser examples/opencode/build-tools.mjs mutant-terminal-preview

# Ordinary typed hosts and bundled images; exact native texture and early-preflight faults.
node --conditions=browser tests/native-host-images/check.mjs all
node --conditions=browser tests/native-host-images/check.mjs wrong-image
node --conditions=browser tests/native-host-images/check.mjs mutant-preflight

# Whole aggregate text conversion shares the ordinary reactive read protocol.
node --conditions=browser tests/native-serialized-memo/check.mjs native
node --conditions=browser tests/native-serialized-memo/check.mjs mutant-read

# Failed imperative snapshots: independent RX conformance and exact compiled fault.
node --conditions=browser tests/native-imperative-snapshot/check.mjs native
node --conditions=browser tests/native-imperative-snapshot/check.mjs mutant-read

# Untracked graph availability, including lexical mixed-read controls and faults.
node --conditions=browser tests/native-graph-peek/check.mjs all
node --conditions=browser tests/native-graph-peek/check.mjs mutant-loading
node --conditions=browser tests/native-graph-peek/check.mjs mutant-late

# Nested resumed catch reaches enclosing catch and executes the tail once.
node --conditions=browser tests/native-nested-await-catch/check.mjs native
node --conditions=browser tests/native-nested-await-catch/check.mjs mutant-tail

# Standing one-shot first paint: initial value, authority, composite and rearm.
node --conditions=browser tests/native-first-paint/check.mjs native
node --conditions=browser tests/native-first-paint/check.mjs mutant-seed
node --conditions=browser tests/native-first-paint/check-composite.mjs
node --conditions=browser tests/native-first-paint/check-rearm.mjs

# Standing question verdict is a separate signal, including quiet and failed answers.
node --conditions=browser tests/native-standing-verdict/check.mjs native
node --conditions=browser tests/native-standing-verdict/check.mjs mutant-read
node --conditions=browser tests/native-standing-verdict/check.mjs mutant-failure
node --conditions=browser tests/native-standing-verdict/check-stream.mjs

# Nested list string concatenation uses ordinary tracked coercion, not JSON.
node --conditions=browser tests/native-list-coercion/check.mjs native
node --conditions=browser tests/native-list-coercion/check.mjs mutant-concat

# Ordinary graph lexical availability and separate dependency authority.
node --conditions=browser tests/native-sampled-left/check.mjs native
node --conditions=browser tests/native-sampled-left/check.mjs mutant-order
node --conditions=browser tests/native-sampled-left/check.mjs mutant-status

# Composite verdict lane, no ordinary hold, first-paint authority and exact faults.
node --conditions=browser tests/native-composite-pending/check.mjs native
node --conditions=browser tests/native-composite-pending/check-adversarial.mjs native
node --conditions=browser tests/native-composite-pending/check-held.mjs native
node --conditions=browser tests/native-composite-pending/check-seeded.mjs native
node --conditions=browser tests/native-composite-pending/check.mjs mutant-initial
node --conditions=browser tests/native-composite-pending/check.mjs mutant-edge
node --conditions=browser tests/native-composite-pending/check-held.mjs mutant-reader
node --conditions=browser tests/native-composite-pending/check-seeded.mjs mutant-seed-hold
