#!/usr/bin/env bash
# Runs ON the VPS, called by scripts/deploy.sh. Builds a release and switches to it only when the build passed.
# Secrets live in /opt/quarn/shared (site.env, agent.env, compose.override.yml), never in git.
set -euo pipefail

SHA="$1"; WHAT="${2:-all}"
ROOT=/opt/quarn
REL="$ROOT/releases/$SHA"
SHARED="$ROOT/shared"
cd "$REL"

# shared state: indexer database and pool list survive every release
rm -rf data && ln -sfn "$SHARED/data" data

echo "→ site: install + build"
set -a; . "$SHARED/site.env"; set +a
# NODE_ENV=production is set above: still install devDependencies, the build needs them (tailwind, typescript)
npm ci --include=dev --no-audit --no-fund --loglevel=error
npm run build
# the CLI tarball served at /quarn.tgz (npx -y https://quarn.xyz/quarn.tgz init)
( cd cli && npm pack --silent >/dev/null && mv -f quarn-*.tgz quarn.tgz )

if [ "$WHAT" != "site" ]; then
  echo "→ backend: docker compose (project quarn)"
  ln -sfn "$SHARED/agent.env" agent/.env
  ( cd agent && docker compose -p quarn --env-file "$SHARED/agent.env" -f docker-compose.yml -f "$SHARED/compose.override.yml" up -d --build )
fi

echo "→ switch current → $SHA"
ln -sfn "$REL" "$ROOT/current"
cd "$ROOT/current"
pm2 delete quarn >/dev/null 2>&1 || true
pm2 start ecosystem.config.cjs --update-env
pm2 save >/dev/null

# health: the site must answer locally within ~40 s
for i in $(seq 1 40); do
  code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3010/ || true)"
  [ "$code" = "200" ] && break
  sleep 1
done
echo "site http $code"
# warm the landing demo cache so the first visitor does not wait on the chain read
curl -s -o /dev/null --max-time 90 http://127.0.0.1:3010/api/quarn/demo &
[ "$code" = "200" ] || { echo "! site is not answering, check: pm2 logs quarn"; exit 1; }

# keep the five newest releases
ls -1dt "$ROOT"/releases/* | tail -n +6 | xargs -r rm -rf
echo "✓ live: $SHA"
