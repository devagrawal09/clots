#!/bin/sh
# Fetch what the generator needs at build time. Safe to run again.
#
#   sh scripts/setup.sh
#
# frontend/upstream/     the ReactiveScript compiler snapshot named in frontend/pins.json
# frontend/node_modules/ the checker projection packages and their dependencies
#
# CLOTS_RX_REPO overrides the ReactiveScript URL, for example with a local clone.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
pin() { node -p "JSON.parse(fs.readFileSync(process.argv[1])).reactivescript.$1" "$root/frontend/pins.json"; }

node -e 'const [a, b] = process.versions.node.split(".").map(Number);
if (a < 22 || a === 22 && b < 18) { console.error("Node 22.18 or newer is required (we test on 24)"); process.exit(1) }'
commit=$(pin commit)
repo=${CLOTS_RX_REPO:-$(pin repo)}
rx="$root/frontend/upstream"
if [ ! -d "$rx/.git" ]; then git init -q "$rx"; fi
if [ "$(git -C "$rx" rev-parse -q --verify HEAD || true)" != "$commit" ]; then
    git -C "$rx" fetch -q --depth 1 "$repo" "$commit"
    git -C "$rx" checkout -q --detach "$commit"
fi
(cd "$root/frontend" && npm ci --no-audit --no-fund)
echo "ready: ReactiveScript $commit"
