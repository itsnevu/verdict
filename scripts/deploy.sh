#!/usr/bin/env bash
# Deploy the committed HEAD to the VPS: ship it as a new release, build there, then switch.
# Usage: npm run deploy            (site + backend)
#        npm run deploy -- site    (site only, skips the Docker backend)
# Needs the "quarn-vps" host alias in ~/.ssh/config (key-based login).
set -euo pipefail

HOST="${QUARN_HOST:-quarn-vps}"
ROOT=/opt/quarn
WHAT="${1:-all}"
cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "! uncommitted changes are NOT deployed (only HEAD ships). Commit first if you want them live."
fi

SHA="$(git rev-parse --short HEAD)"
REL="$ROOT/releases/$SHA"
echo "→ shipping $SHA ($(git log -1 --pretty=%s | cut -c1-60)) to $HOST:$REL"
git archive --format=tar HEAD | ssh "$HOST" "rm -rf '$REL' && mkdir -p '$REL' && tar -x -C '$REL'"

# pool list for the indexer lives outside git (data/ is ignored); refresh it when present
if [ -f data/pools.json ]; then
  scp -q data/pools.json "$HOST:$ROOT/shared/data/pools.json"
fi

ssh "$HOST" "bash '$REL/scripts/remote-deploy.sh' '$SHA' '$WHAT'"
