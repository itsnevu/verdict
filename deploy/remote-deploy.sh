#!/usr/bin/env bash
# Runs ON the server as root, through /opt/quarn/bin/quarn-gate (called by deploy/deploy.sh from the laptop).
#   deploy   <sha> <site|api|all>   build, test before switching, switch, check again (failure = automatic way back)
#   rollback <site|api|all> [sha]   back to the release that was live before (or a given sha)
#   status
#
# Layout in /opt/quarn:
#   releases/<sha>   the commit (git archive), root-owned, read-only for quarn. Scripts, compose files and
#                    quarn.caddy that root runs always come from here.
#   builds/<sha>     a copy owned by user quarn: npm ci, next build and pm2 run from here. Next never runs as root,
#                    and quarn cannot change what root runs.
#   current-site -> builds/<sha>;  current-api -> releases/<sha>
#   shared/site.env (root:quarn 640), shared/agent.env (root 600), shared/data (quarn: SQLite index, pools.json)
#   history-{site,api}   shas that were live, for rollback
set -euo pipefail
umask 022

ROOT=/opt/quarn
SHARED="$ROOT/shared"
APPUSER=quarn
KEEP=5
SITE_PORT=3010
SMOKE_PORT=3011
API_PORT=8080

log() { printf '→ %s\n' "$*"; }
warn() { printf '! %s\n' "$*" >&2; }
die() { warn "$*"; exit 1; }

# a command as user quarn with a clean environment (root's environment and agent.env never leak in)
as_app() {
  # starts in quarn's home: root's working directory (/root) is not readable by quarn, and Node looks there
  sudo -u "$APPUSER" -H env -i HOME="/home/$APPUSER" PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 \
    NEXT_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 npm_config_update_notifier=false PM2_HOME="/home/$APPUSER/.pm2" \
    bash -c 'cd "$HOME" && exec "$@"' as_app "$@"
}

http_code() { curl -s -o /dev/null -m 5 -w '%{http_code}' "$1" 2>/dev/null || true; }
wait_ok() { # url seconds
  local url="$1" n="${2:-60}" code=000
  for _ in $(seq 1 "$n"); do
    code="$(http_code "$url")"
    case "$code" in 2??|3??) return 0 ;; esac
    sleep 1
  done
  warn "$url → http $code"
  return 1
}

compose() { # <release dir> args...
  local rel="$1"; shift
  RELEASE="$(basename "$rel")" docker compose -p quarn --env-file "$SHARED/agent.env" \
    -f "$rel/agent/docker-compose.yml" -f "$rel/deploy/vps/compose.vps.yml" "$@"
}

live_sha() { [ -L "$ROOT/current-$1" ] && basename "$(readlink -f "$ROOT/current-$1")" || true; }
set_link() { ln -sfn "$2" "$ROOT/current-$1.new" && mv -T "$ROOT/current-$1.new" "$ROOT/current-$1"; }

pm2_apply() { # <release dir holding the ecosystem file>
  as_app pm2 startOrReload "$1/deploy/vps/ecosystem.config.cjs" --only quarn --update-env >/dev/null
  as_app pm2 save --force >/dev/null
}

# ---------- site ----------

prepare_build() {
  local b="$ROOT/builds/$SHA" tmp="$ROOT/builds/.tmp-$SHA"
  [ -d "$b" ] && return
  log "copy the release into a build folder owned by $APPUSER"
  rm -rf "$tmp"; cp -a "$REL/." "$tmp/"
  # shared state: the SQLite index and pools.json survive every release
  rm -rf "$tmp/data"; ln -s "$SHARED/data" "$tmp/data"
  chown -R "$APPUSER:$APPUSER" "$tmp"; chown -h "$APPUSER:$APPUSER" "$tmp/data"
  mv -T "$tmp" "$b"
}

build_site() {
  local b="$ROOT/builds/$SHA"
  if [ -f "$b/.built-site" ]; then log "site: already built for $SHA, reused"; return; fi
  log "site: npm ci (lockfile and package integrity hashes must match)"
  as_app bash -c "cd '$b' && npm ci --include=dev --no-audit --no-fund --loglevel=error"
  check_versions
  log "site: next build"
  as_app bash -c "set -a; . '$SHARED/site.env'; set +a; cd '$b' && NODE_ENV=production npm run build"
  # the CLI tarball served at /quarn.tgz (npx -y https://quarn.xyz/quarn.tgz init)
  as_app bash -c "cd '$b/cli' && npm pack --silent >/dev/null && mv -f quarn-*.tgz quarn.tgz"
  touch "$b/.built-site"
}

# Next/React must be patched (CVE-2025-55182 / CVE-2025-66478 RSC remote code execution, the way the old server
# was taken over). A version below the floor of its line is refused.
check_versions() {
  as_app node -e '
    const dir = process.argv[1];
    const ver = (p) => require(require.resolve(p + "/package.json", { paths: [dir] })).version.split("-")[0];
    const floors = {
      next: { "15.0": "15.0.5", "15.1": "15.1.9", "15.2": "15.2.6", "15.3": "15.3.6", "15.4": "15.4.8", "15.5": "15.5.7", "16.0": "16.0.7" },
      react: { "19.0": "19.0.1", "19.1": "19.1.2", "19.2": "19.2.1" },
      "react-dom": { "19.0": "19.0.1", "19.1": "19.1.2", "19.2": "19.2.1" },
    };
    const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number);
      for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
    const out = [];
    for (const [p, table] of Object.entries(floors)) {
      const v = ver(p), line = v.split(".").slice(0, 2).join("."), lines = Object.keys(table);
      const ok = table[line] ? cmp(v, table[line]) >= 0 : cmp(v, lines[lines.length - 1] + ".99999") > 0;
      if (!ok) { console.error(`! ${p} ${v} is not patched (needs ${table[line] || "a line newer than " + lines.at(-1)})`); process.exit(1); }
      out.push(`${p} ${v}`);
    }
    console.log("  patched: " + out.join(", "));
  ' "$ROOT/builds/$SHA"
}

# first deploy on an empty database: load the pool list once so the indexer has something to index
seed_pools() {
  local b="$ROOT/builds/$SHA"
  [ -f "$SHARED/data/pools.json" ] || { warn "no pools.json yet: the indexer starts empty (deploy.sh sends it when data/pools.json exists)"; return 0; }
  local n
  n="$(as_app bash -c "cd '$b' && node -e 'const D=require(\"better-sqlite3\");try{const d=new D(\"data/index.db\",{readonly:true});console.log(d.prepare(\"select count(*) n from pools\").get().n)}catch{console.log(0)}'")"
  [ "${n:-0}" -gt 0 ] && return 0
  log "site: empty index, seeding pools from pools.json"
  as_app bash -c "set -a; . '$SHARED/site.env'; set +a; cd '$b' && npx tsx scripts/seed-pools.ts" || warn "pool seed failed; the site still runs, run it again with the next deploy"
}

# run the new build on a spare port and make sure it answers, BEFORE the symlink moves
smoke_site() {
  local logf="/tmp/quarn-smoke.log"
  log "site: test the new build on 127.0.0.1:$SMOKE_PORT before switching"
  # 9>&-: the smoke server must not inherit the deploy lock (a leftover would block every later deploy)
  as_app bash -c "set -a; . '$SHARED/site.env'; set +a; export NODE_ENV=production QUARN_BACKGROUND=0 QUARN_WARMER=0; cd '$ROOT/builds/$SHA' && exec node node_modules/next/dist/bin/next start -p $SMOKE_PORT -H 127.0.0.1" >"$logf" 2>&1 9>&- &
  local pid=$! ok=0
  wait_ok "http://127.0.0.1:$SMOKE_PORT/" 90 || ok=1
  kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true
  # Next renames itself to "next-server", so stop it by the port it holds, never by name (the live site is also next-server)
  fuser -s -k -TERM -n tcp "$SMOKE_PORT" 2>/dev/null || true
  sleep 1
  fuser -s -k -KILL -n tcp "$SMOKE_PORT" 2>/dev/null || true
  if [ "$ok" != 0 ]; then tail -n 40 "$logf" >&2; die "site: the new build does not answer, deploy stopped (live site unchanged)"; fi
}

switch_site() {
  local prev; prev="$(live_sha site)"
  log "site: switch current-site → $SHA${prev:+ (was $prev)}"
  set_link site "$ROOT/builds/$SHA"
  pm2_apply "$REL"
  if ! wait_ok "http://127.0.0.1:$SITE_PORT/" 60; then
    as_app pm2 logs quarn --lines 30 --nostream >&2 || true
    if [ -n "$prev" ] && [ -d "$ROOT/builds/$prev" ]; then
      warn "site unhealthy after the switch, going back to $prev"
      set_link site "$ROOT/builds/$prev"; pm2_apply "$ROOT/releases/$prev"
    fi
    die "site failed its health check"
  fi
  echo "$SHA" >> "$ROOT/history-site"
  # warm the landing demo so the first visitor does not wait on a chain read
  # (own user agent: middleware.ts turns away curl's default one on /api/quarn/*)
  curl -s -o /dev/null --max-time 90 -A "quarn-deploy-warmup" "http://127.0.0.1:$SITE_PORT/api/quarn/demo" 9>&- &
}

# ---------- api (docker: api, worker, postgres, redis) ----------

build_api() {
  log "api + worker: docker build (image quarn-agent:$SHA)"
  compose "$REL" build --pull api worker
}

switch_api() {
  local prev; prev="$(live_sha api)"
  log "api: start quarn-agent:$SHA${prev:+ (was $prev)}"
  compose "$REL" up -d --no-build postgres redis api worker
  if ! wait_ok "http://127.0.0.1:$API_PORT/v1/health" 90; then
    compose "$REL" logs --tail 40 api >&2 || true
    if [ -n "$prev" ] && docker image inspect "quarn-agent:$prev" >/dev/null 2>&1; then
      warn "api unhealthy, going back to $prev"
      compose "$ROOT/releases/$prev" up -d --no-build api worker
    fi
    die "api failed its health check"
  fi
  set_link api "$REL"
  echo "$SHA" >> "$ROOT/history-api"
  usage_role
}

# read-only Postgres role for the owner's Usage page (counts only). Made once the API has created its tables.
usage_role() {
  local pw; pw="$(grep -E '^USAGE_DB_PASSWORD=' "$SHARED/agent.env" | cut -d= -f2-)"
  [ -n "$pw" ] || return 0
  docker exec -i quarn-postgres-1 psql -q -U verdict -d verdict -v ON_ERROR_STOP=1 -v pw="$pw" >/dev/null <<'SQL' || warn "usage role not ready yet (tables may still be missing); it is retried on the next api deploy"
SELECT format('CREATE ROLE quarn_usage LOGIN PASSWORD %L', :'pw') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'quarn_usage') \gexec
SELECT format('ALTER ROLE quarn_usage PASSWORD %L', :'pw') \gexec
GRANT SELECT ON agent_calls, users, user_keys, tokens, scores TO quarn_usage;
SQL
}

install_caddy() {
  local src="$REL/deploy/vps/quarn.caddy" dst=/etc/caddy/sites/quarn.caddy
  cmp -s "$src" "$dst" 2>/dev/null && return
  log "caddy: install the new quarn.caddy, validate, then reload (never restart)"
  [ -f "$dst" ] && cp -p "$dst" "$dst.prev"
  install -m 644 "$src" "$dst"
  if ! caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/tmp/quarn-caddy-validate.log 2>&1; then
    tail -n 20 /tmp/quarn-caddy-validate.log >&2
    if [ -f "$dst.prev" ]; then mv -f "$dst.prev" "$dst"; else rm -f "$dst"; fi
    die "quarn.caddy is not valid; Caddy was not reloaded, the old config keeps running"
  fi
  systemctl reload caddy
}

# keep the KEEP newest releases/builds plus whatever is live; drop images of releases that are gone
cleanup() {
  local live=" $(live_sha site) $(live_sha api) " d sha img
  for d in releases builds; do
    while read -r sha; do
      [ -n "$sha" ] || continue
      [[ "$live" == *" $sha "* ]] && continue
      rm -rf "${ROOT:?}/$d/$sha"
    done < <(ls -1t "$ROOT/$d" 2>/dev/null | grep -E '^[0-9a-f]{12}$' | tail -n +$((KEEP + 1)))
  done
  while read -r img; do
    [ -d "$ROOT/releases/${img##*:}" ] || docker image rm "$img" >/dev/null 2>&1 || true
  done < <(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^quarn-agent:[0-9a-f]{12}$' || true)
}

targets() { case "$1" in all) echo "api site" ;; *) echo "$1" ;; esac; }

status() {
  printf '  %-5s live=%-12s 127.0.0.1:%-5s http %s\n' site "$(live_sha site)" "$SITE_PORT" "$(http_code "http://127.0.0.1:$SITE_PORT/")"
  printf '  %-5s live=%-12s 127.0.0.1:%-5s http %s\n' api "$(live_sha api)" "$API_PORT" "$(http_code "http://127.0.0.1:$API_PORT/v1/health")"
  echo "  releases kept: $(ls -1t "$ROOT/releases" 2>/dev/null | grep -E '^[0-9a-f]{12}$' | tr '\n' ' ')"
}

# ---------- commands ----------

cmd="${1:-}"; shift || true
case "$cmd" in
  deploy)
    SHA="${1:?sha}"; WHAT="${2:-all}"
    REL="$ROOT/releases/$SHA"
    [ -d "$REL" ] || die "release $SHA is not there"
    for f in site.env agent.env; do [ -f "$SHARED/$f" ] || die "$SHARED/$f is missing; run: bash deploy/deploy.sh setup"; done
    log "deploy $SHA ($WHAT)"
    T="$(targets "$WHAT")"
    # 1) build and test everything first; if anything fails, production does not change
    for t in $T; do
      case "$t" in
        site) prepare_build; build_site; seed_pools; smoke_site ;;
        api) build_api ;;
      esac
    done
    # 2) switch: api first (the site talks to it), then the site; each is checked and goes back on failure
    for t in $T; do
      case "$t" in api) switch_api ;; site) switch_site ;; esac
    done
    install_caddy
    cleanup
    status
    log "✓ live: $SHA ($WHAT)"
    ;;
  rollback)
    WHAT="${1:?target}"; WANT="${2:-}"
    for t in $(targets "$WHAT"); do
      cur="$(live_sha "$t")"; to="$WANT"
      if [ -z "$to" ]; then
        mapfile -t hist < <(grep -E '^[0-9a-f]{12}$' "$ROOT/history-$t" 2>/dev/null || true)
        idx=-1
        for i in "${!hist[@]}"; do [ "${hist[$i]}" = "$cur" ] && idx=$i; done
        for ((i = idx - 1; i >= 0; i--)); do
          c="${hist[$i]}"; [ "$c" != "$cur" ] || continue
          if [ "$t" = api ]; then docker image inspect "quarn-agent:$c" >/dev/null 2>&1 && { to="$c"; break; }
          else [ -f "$ROOT/builds/$c/.built-site" ] && { to="$c"; break; }; fi
        done
      fi
      [ -n "$to" ] || die "$t: no older release is still kept"
      [ "$to" != "$cur" ] || { log "$t: already on $to"; continue; }
      log "$t: rollback $cur → $to"
      if [ "$t" = api ]; then
        docker image inspect "quarn-agent:$to" >/dev/null 2>&1 || die "image quarn-agent:$to is gone"
        compose "$ROOT/releases/$to" up -d --no-build api worker
        wait_ok "http://127.0.0.1:$API_PORT/v1/health" 90 || die "api $to unhealthy after rollback"
        set_link api "$ROOT/releases/$to"
      else
        [ -f "$ROOT/builds/$to/.built-site" ] || die "no site build for $to"
        set_link site "$ROOT/builds/$to"; pm2_apply "$ROOT/releases/$to"
        wait_ok "http://127.0.0.1:$SITE_PORT/" 60 || die "site $to unhealthy after rollback"
      fi
      log "✓ $t back on $to"
    done
    status
    ;;
  status) status ;;
  *) die "usage: deploy <sha> <target> | rollback <target> [sha] | status" ;;
esac
