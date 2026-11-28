#!/usr/bin/env bash
# One-time setup of Quarn on the shared VPS (Ubuntu 24.04), run as root through: bash deploy/deploy.sh setup
# Safe to run again (idempotent). It does NOT touch sshd, ufw, apt sources, Docker daemon settings, Caddy's main
# Caddyfile or anything of raqio: those are already set up on this server. What it does:
#   - non-root user `quarn` (no login shell, not in the docker or sudo group); pm2 runs as quarn and starts at boot
#   - /opt/quarn/{releases,builds,shared,bin,incoming}; NEW random secrets in shared/*.env (never printed)
#   - quarn-gate, the only entry point deploys use (installed root-owned, quarn cannot change it)
set -euo pipefail
umask 022
SRC="${1:?folder holding quarn-gate.sh}"
ROOT=/opt/quarn
APPUSER=quarn

log() { printf '→ %s\n' "$*"; }
die() { printf '! %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "must run as root"
command -v docker >/dev/null || die "docker is missing (it should already be installed on this server)"
command -v pm2 >/dev/null || die "pm2 is missing (it should already be installed globally)"
command -v caddy >/dev/null || die "caddy is missing"

# better-sqlite3 (the site's index) ships no prebuilt binary for this Node, so npm compiles it: make + g++ from Ubuntu
if ! command -v make >/dev/null || ! command -v g++ >/dev/null; then
  log "build-essential + python3 (compiles better-sqlite3)"
  DEBIAN_FRONTEND=noninteractive apt-get -y -q install build-essential python3 >/dev/null
fi

log "user $APPUSER (non-root, no login shell, not in docker/sudo)"
id "$APPUSER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "/home/$APPUSER" --shell /usr/sbin/nologin "$APPUSER"
chmod 750 "/home/$APPUSER"
for grp in docker sudo; do
  if id -nG "$APPUSER" | tr ' ' '\n' | grep -qx "$grp"; then die "$APPUSER is in group $grp; remove it first"; fi
done

log "folders in $ROOT"
install -d -m 755 -o root -g root "$ROOT" "$ROOT/releases" "$ROOT/builds" "$ROOT/bin"
install -d -m 750 -o root -g "$APPUSER" "$ROOT/shared"
install -d -m 700 -o root -g root "$ROOT/incoming"
# the site's SQLite index (swaps, candles, sessions) and pools.json: written by the site, so owned by quarn
install -d -m 750 -o "$APPUSER" -g "$APPUSER" "$ROOT/shared/data"
install -m 755 -o root -g root "$SRC/quarn-gate.sh" "$ROOT/bin/quarn-gate"
ln -sfn "$ROOT/bin/quarn-gate" /usr/local/sbin/quarn-gate

# new secrets: made once, never overwritten by a re-run, never printed
if [ ! -f "$ROOT/shared/agent.env" ]; then
  log "new secrets in $ROOT/shared (random, not printed)"
  PG="$(openssl rand -hex 24)"
  USAGE_PW="$(openssl rand -hex 24)"
  ( umask 077
    cat > "$ROOT/shared/agent.env" <<ENV
# Made by deploy/vps/provision.sh $(date -u +%F). NEW random secrets; never commit, never print.
# Used by docker compose (api, worker, postgres, redis). After a change: bash deploy/deploy.sh api
POSTGRES_PASSWORD=$PG
# read-only role for the owner's Usage page (made by remote-deploy.sh once the API created its tables)
USAGE_DB_PASSWORD=$USAGE_PW
RPC_URL=https://rpc.elysium.kinetiq.xyz,https://elysium-rpc.publicnode.com
APP_DOMAIN=app.quarn.xyz
# the API listens on 127.0.0.1 only; its one proxy hop is the site's /mcp relay, which sets X-Forwarded-For
TRUST_PROXY_HOPS=1
LOG_LEVEL=info
# ---- outside services: fill in by hand (old values count as leaked, use new ones) ----
TELEGRAM_BOT_TOKEN=
ATTESTER_PRIVATE_KEY=
ORACLE_ADDRESS=
ENV
    cat > "$ROOT/shared/site.env" <<ENV
# Made by deploy/vps/provision.sh $(date -u +%F). Used by the build and by pm2 (user quarn). After a change: bash deploy/deploy.sh site
NEXT_PUBLIC_SITE_URL=https://quarn.xyz
NEXT_PUBLIC_APP_URL=https://app.quarn.xyz
NEXT_PUBLIC_DOCS_URL=https://docs.quarn.xyz
NEXT_PUBLIC_X_URL=https://x.com/QuarnAgent
QUARN_API_URL=http://127.0.0.1:8080
# signs the qrn_sess cookie; without it middleware falls back to 'dev' and sessions could be forged
SESSION_SECRET=$(openssl rand -hex 32)
INTERNAL_TOKEN=$(openssl rand -hex 32)
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz
ELYSIUM_BG_RPC_URL=https://elysium-rpc.publicnode.com
# Caddy is the one proxy in front of the site
TRUST_PROXY=1
PROXY_HOPS=1
USAGE_DB_URL=postgres://quarn_usage:$USAGE_PW@127.0.0.1:5433/verdict
QUARN_WARMER=1
# ---- fill in by hand ----
# owner wallet(s) that may open the Usage page, comma separated
OWNER_WALLETS=
X_BEARER_TOKEN=
ENV
  )
  unset PG USAGE_PW
fi
chown root:root "$ROOT/shared/agent.env"; chmod 600 "$ROOT/shared/agent.env"
chown root:"$APPUSER" "$ROOT/shared/site.env"; chmod 640 "$ROOT/shared/site.env"

log "pm2 starts at boot as $APPUSER"
env PATH="$PATH" pm2 startup systemd -u "$APPUSER" --hp "/home/$APPUSER" >/dev/null
systemctl enable "pm2-$APPUSER" >/dev/null 2>&1 || true

grep -q 'import /etc/caddy/sites/\*.caddy' /etc/caddy/Caddyfile || die "/etc/caddy/Caddyfile does not import /etc/caddy/sites/*.caddy; ask before changing it"
log "✓ setup done. Fill OWNER_WALLETS (and any keys you use) in $ROOT/shared/site.env and agent.env, then: bash deploy/deploy.sh"
