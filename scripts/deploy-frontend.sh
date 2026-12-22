#!/usr/bin/env bash
# Builds the frontend and publishes it on LUAX, where Nginx serves it directly.
#
#   scripts/deploy-frontend.sh production   # openmun.app         -> /var/www/openmun
#   scripts/deploy-frontend.sh pruebas      # pruebas.openmun.app -> /var/www/openmun-pruebas
#
# Each deploy goes to /var/www/<site>.release-<sha7>; the site path is a symlink swapped in one
# step (ln -sfnT), the newest 5 releases are kept, and the script prints the rollback command.
#
# Build settings: .env.production (tracked, public), plus an optional untracked
# .env.production.local. Never printed.
#
# SSH host and key come from LUAX.bat: ../ssh/LUAX.bat (the folder next to the main checkout), or the
# older ../LUAX.bat. Override them with LUAX_SSH_HOST=user@host and LUAX_SSH_KEY=/path/to/key.
set -euo pipefail

target=${1:-}
case "$target" in
  production)
    site=openmun
    host=openmun.app
    api=https://api.openmun.app
    maintenance=   # src/maintenance.js decides
    ;;
  pruebas)
    site=openmun-pruebas
    host=pruebas.openmun.app
    api=https://pruebasapi.openmun.app
    maintenance=false   # the test site never shows the maintenance page
    ;;
  *)
    echo "Usage: $0 <production|pruebas>" >&2
    exit 2
    ;;
esac

repo=$(git rev-parse --show-toplevel)
cd "$repo"

if [ -n "$(git status --porcelain)" ]; then
  echo "Refusing to deploy: the working tree has uncommitted changes. Commit or stash them first." >&2
  git status --short >&2
  exit 1
fi

# --- SSH settings from LUAX.bat -------------------------------------------------------------------
find_luax_bat() {
  local main candidate
  main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")   # from a worktree too
  for candidate in "$repo/../ssh/LUAX.bat" "$main/../ssh/LUAX.bat" "$repo/../LUAX.bat" "$main/../LUAX.bat"; do
    if [ -f "$candidate" ]; then echo "$candidate"; return 0; fi
  done
  return 1
}

ssh_host=${LUAX_SSH_HOST:-}
ssh_key=${LUAX_SSH_KEY:-}
if [ -z "$ssh_host" ] || [ -z "$ssh_key" ]; then
  bat=$(find_luax_bat) || { echo "LUAX.bat not found in ../ssh or next to the repository; set LUAX_SSH_HOST and LUAX_SSH_KEY." >&2; exit 1; }
  bat_text=$(tr -d '\r' < "$bat")
  # ssh -i "C:\...\oracle\llaveluax.key" ubuntu@82.70.73.77, or the key's name alone after a line
  # cd /d "C:\...\oracle>"; without that line it is next to LUAX.bat.
  key_dir=$(printf '%s\n' "$bat_text" | sed -n 's/^cd \/d "\(.*\)"$/\1/p' | head -n1 | tr -d '>' | sed 's#[\]#/#g')
  key_name=$(printf '%s\n' "$bat_text" | sed -n 's/^ssh -i "\([^"]*\)".*/\1/p' | head -n1 | sed 's#[\]#/#g')
  case "$key_name" in
    /*|[A-Za-z]:/*) ;;
    *) key_name="${key_dir:-$(dirname "$bat")}/$key_name" ;;
  esac
  [ -z "$ssh_host" ] && ssh_host=$(printf '%s\n' "$bat_text" | sed -n 's/^ssh -i "[^"]*" \([^ ]*@[^ ]*\).*/\1/p' | head -n1)
  [ -z "$ssh_key" ] && ssh_key=$key_name
fi
[ -n "$ssh_host" ] && [ -f "$ssh_key" ] || { echo "Could not work out the SSH host/key (host='$ssh_host')." >&2; exit 1; }
ssh_ip=${ssh_host#*@}
remote() { ssh -i "$ssh_key" -o BatchMode=yes -o ConnectTimeout=20 "$ssh_host" "$@"; }

# --- Build ---------------------------------------------------------------------------------------
sha=$(git rev-parse --short=7 HEAD)

echo "Building $target ($sha) for https://$host with API $api"
# Environment variables win over every .env file in Vite.
VITE_MAINTENANCE=$maintenance VITE_LUAX_API_URL=$api VITE_PUBLIC_APP_URL=https://$host npm run build --silent
node scripts/check-no-cloudflare.mjs dist

# --- Upload and swap -----------------------------------------------------------------------------
release=/var/www/$site.release-$sha
if remote "test -e '$release'"; then
  release=$release.$(date -u +%Y%m%d%H%M%S)
fi
echo "Uploading to $ssh_ip:$release"
tar -C dist -czf - . | remote "set -e
  sudo mkdir -p '$release.uploading'
  sudo tar -xzf - --no-same-owner -C '$release.uploading'
  sudo chown -R root:root '$release.uploading'
  sudo chmod -R u=rwX,go=rX '$release.uploading'
  sudo mv '$release.uploading' '$release'"

previous=$(remote "if [ -L /var/www/$site ]; then readlink -f /var/www/$site; fi")
remote "sudo ln -sfnT '$release' /var/www/$site"
echo "Live: /var/www/$site -> $release"

# Keep the newest 5 releases (never the live one).
remote "set -e
  live=\$(readlink -f /var/www/$site)
  ls -1dt /var/www/$site.release-* 2>/dev/null | tail -n +6 | while read -r old; do
    case \"\$old\" in
      /var/www/$site.release-*) [ \"\$old\" = \"\$live\" ] || { echo \"Removing \$old\"; sudo rm -rf -- \"\$old\"; } ;;
    esac
  done"

# --- Check and rollback hint ---------------------------------------------------------------------
status=$(curl -s -o /dev/null -w '%{http_code}' --resolve "$host:443:$ssh_ip" "https://$host/" || true)
echo "Direct check https://$host/ via $ssh_ip: HTTP $status"
if [ -n "$previous" ] && [ "$previous" != "$release" ]; then
  echo "Rollback: ssh -i \"$ssh_key\" $ssh_host \"sudo ln -sfnT '$previous' /var/www/$site\""
else
  echo "No previous release to roll back to."
fi
