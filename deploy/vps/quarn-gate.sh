#!/usr/bin/env bash
# The deploy entry point on the server: /opt/quarn/bin/quarn-gate (installed by provision.sh, root-owned, the quarn
# user cannot change it). deploy/deploy.sh calls it over SSH. Commands:
#   receive  <sha12> <sha256>     tar.gz on stdin; kept only when the checksum matches
#   pools    <sha256>             data/pools.json on stdin (the indexer's pool list, not in git)
#   deploy   <sha12> <site|api|all>
#   rollback <site|api|all> [sha12]
#   status
set -euo pipefail
umask 022
ROOT=/opt/quarn
MAX_BYTES=$((300 * 1024 * 1024))

if [ -n "${SSH_ORIGINAL_COMMAND:-}" ]; then read -r -a ARGS <<< "$SSH_ORIGINAL_COMMAND"; else ARGS=("$@"); fi
if [ "${#ARGS[@]}" -gt 0 ] && [[ "${ARGS[0]}" == *quarn-gate ]]; then ARGS=("${ARGS[@]:1}"); fi

die() { echo "! $*" >&2; exit 2; }
is_sha() { [[ "${1:-}" =~ ^[0-9a-f]{12}$ ]]; }
is_what() { [[ "${1:-}" =~ ^(site|api|all)$ ]]; }

# deploy script of the live release (for rollback/status); releases are root-owned, so root may run it
live_script() {
  local t sha newest
  for t in site api; do
    if [ -L "$ROOT/current-$t" ]; then
      sha="$(basename "$(readlink -f "$ROOT/current-$t")")"
      [ -f "$ROOT/releases/$sha/deploy/remote-deploy.sh" ] && { echo "$ROOT/releases/$sha/deploy/remote-deploy.sh"; return; }
    fi
  done
  newest="$(ls -1dt "$ROOT"/releases/*/deploy/remote-deploy.sh 2>/dev/null | head -1 || true)"
  [ -n "$newest" ] || die "no release on the server yet"
  echo "$newest"
}

lock() { exec 9>"$ROOT/.deploy.lock"; flock -n 9 || die "another deploy is running on the server, try again later"; }

verb="${ARGS[0]:-}"
case "$verb" in
  receive)
    [ "${#ARGS[@]}" -eq 3 ] || die "usage: receive <sha12> <sha256>"
    sha="${ARGS[1]}"; sum="${ARGS[2]}"
    is_sha "$sha" || die "bad release sha"
    [[ "$sum" =~ ^[0-9a-f]{64}$ ]] || die "bad checksum"
    lock
    rel="$ROOT/releases/$sha"; staging="$ROOT/releases/.incoming-$sha"
    tmp="$(mktemp -p "$ROOT/incoming")"
    trap 'rm -f "$tmp"; rm -rf "$staging"' EXIT
    head -c "$((MAX_BYTES + 1))" > "$tmp"
    [ "$(stat -c %s "$tmp")" -le "$MAX_BYTES" ] || die "archive over $((MAX_BYTES / 1024 / 1024)) MB, refused"
    echo "$sum  $tmp" | sha256sum -c --status - || die "archive checksum does not match (damaged or changed on the way), refused"
    if [ -d "$rel" ] && [ "$(cat "$rel/.archive-sha256" 2>/dev/null)" = "$sum" ]; then echo "→ release $sha already on the server (same checksum), reused"; exit 0; fi
    if [ -d "$rel" ]; then
      for t in site api; do [ "$(basename "$(readlink -f "$ROOT/current-$t" 2>/dev/null)")" = "$sha" ] && die "release $sha is live with different content; make a new commit"; done
      rm -rf "$rel" "$ROOT/builds/$sha"
    fi
    rm -rf "$staging"; install -d -m 755 "$staging"
    # GNU tar refuses absolute paths and '..'; files are owned by root, never by what the archive says
    tar -xzf "$tmp" -C "$staging" --no-same-owner --no-same-permissions
    echo "$sum" > "$staging/.archive-sha256"
    chown -R root:root "$staging"; chmod -R go-w "$staging"
    mv -T "$staging" "$rel"
    echo "→ received: $sha ($(du -sh "$rel" | cut -f1), sha256 ok)"
    ;;
  pools)
    [ "${#ARGS[@]}" -eq 2 ] || die "usage: pools <sha256>"
    sum="${ARGS[1]}"; [[ "$sum" =~ ^[0-9a-f]{64}$ ]] || die "bad checksum"
    tmp="$(mktemp -p "$ROOT/incoming")"; trap 'rm -f "$tmp"' EXIT
    head -c $((5 * 1024 * 1024 + 1)) > "$tmp"
    [ "$(stat -c %s "$tmp")" -le $((5 * 1024 * 1024)) ] || die "pools.json over 5 MB, refused"
    echo "$sum  $tmp" | sha256sum -c --status - || die "pools.json checksum does not match, refused"
    node -e 'const a = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); if (!Array.isArray(a)) process.exit(1)' "$tmp" || die "pools.json is not a JSON array"
    install -m 640 -o quarn -g quarn "$tmp" "$ROOT/shared/data/pools.json"
    echo "→ pools.json updated ($(stat -c %s "$tmp") bytes)"
    ;;
  deploy)
    [ "${#ARGS[@]}" -eq 3 ] || die "usage: deploy <sha12> <site|api|all>"
    sha="${ARGS[1]}"; what="${ARGS[2]}"
    is_sha "$sha" || die "bad release sha"; is_what "$what" || die "target is site, api or all"
    [ -f "$ROOT/releases/$sha/deploy/remote-deploy.sh" ] || die "release $sha has not been received"
    lock
    bash "$ROOT/releases/$sha/deploy/remote-deploy.sh" deploy "$sha" "$what"
    ;;
  rollback)
    [ "${#ARGS[@]}" -ge 2 ] && [ "${#ARGS[@]}" -le 3 ] || die "usage: rollback <site|api|all> [sha12]"
    what="${ARGS[1]}"; sha="${ARGS[2]:-}"
    is_what "$what" || die "target is site, api or all"; [ -z "$sha" ] || is_sha "$sha" || die "bad release sha"
    lock
    bash "$(live_script)" rollback "$what" ${sha:+"$sha"}
    ;;
  status)
    bash "$(live_script)" status
    ;;
  *) die "unknown command; use receive, pools, deploy, rollback or status" ;;
esac
