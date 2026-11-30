#!/usr/bin/env bash
# Deploy Quarn to the VPS in one command (Git Bash on Windows):
#   bash deploy/deploy.sh [site|api|all]            ship HEAD as a new release, build on the server, switch when healthy
#   bash deploy/deploy.sh rollback [site|api|all] [SHA]
#   bash deploy/deploy.sh status
#   bash deploy/deploy.sh setup                     once per new server: user quarn, folders, new secrets, pm2 at boot
# (npm run deploy -- <same arguments>)
#
# Safety of the path:
#   - the server's host key is pinned in deploy/vps/known_hosts; StrictHostKeyChecking=yes, ed25519 only, other
#     known_hosts files ignored. A fake server or a changed host key = connection refused, never an automatic "yes".
#   - the archive's sha256 is computed here and checked again on the server before it is unpacked (quarn-gate receive).
#   - dependencies are locked: npm ci (lockfile + integrity hashes), docker images built from the release.
# Host: ssh alias "quarn-vps" (~/.ssh/config) or QUARN_HOST=root@IP; extra options in QUARN_SSH_OPTS.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

HOST="${QUARN_HOST:-quarn-vps}"
KNOWN="$PWD/deploy/vps/known_hosts"
read -r -a EXTRA <<< "${QUARN_SSH_OPTS:-}"
SSH=(ssh -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$KNOWN" -o GlobalKnownHostsFile=/dev/null
  -o HostKeyAlgorithms=ssh-ed25519 -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes
  -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30 "${EXTRA[@]}")

gate() { "${SSH[@]}" "$HOST" quarn-gate "$@"; }

CMD="${1:-all}"
case "$CMD" in
  setup)
    echo "→ setup $HOST (user quarn, /opt/quarn, new secrets, pm2 at boot)"
    tar -C deploy/vps -cf - provision.sh quarn-gate.sh | "${SSH[@]}" "$HOST" \
      'd=$(mktemp -d) && tar -xf - -C "$d" && bash "$d/provision.sh" "$d"; rc=$?; rm -rf "$d"; exit $rc'
    exit
    ;;
  status) gate status; exit ;;
  rollback) echo "→ rollback ${2:-all}${3:+ to $3} on $HOST"; gate rollback "${2:-all}" ${3:+"$3"}; exit ;;
  site|api|all) WHAT="$CMD" ;;
  *) echo "usage: bash deploy/deploy.sh [site|api|all] | rollback [target] [sha] | status | setup" >&2; exit 2 ;;
esac

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "! uncommitted changes are NOT deployed (only HEAD ships)."
fi

SHA="$(git rev-parse --short=12 HEAD)"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
# what the server never runs stays out of the archive
git archive --format=tar.gz HEAD -- . ':(exclude)video' ':(exclude)tests' ':(exclude)agent/coverage' \n  ':(exclude)agent/DECISIONS.md' ':(exclude)agent/PROGRESS.md' ':(exclude)agent/REPORT.md' ':(exclude)*.mp4' > "$TMP"
SUM="$(sha256sum "$TMP" | cut -d' ' -f1)"
echo "→ ship $SHA ($(git log -1 --pretty=%s | cut -c1-60)) to $HOST, $(du -h "$TMP" | cut -f1), sha256 ${SUM:0:16}…"
gate receive "$SHA" "$SUM" < "$TMP"

# the indexer's pool list is not in git (data/ is ignored): send it when it exists here
if [ -f data/pools.json ] && [ "$WHAT" != api ]; then
  gate pools "$(sha256sum data/pools.json | cut -d' ' -f1)" < data/pools.json
fi

gate deploy "$SHA" "$WHAT"
