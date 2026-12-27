#!/usr/bin/env bash
# Backup restore drill, run on LUAX: dump one OpenMUN database, restore it into a scratch database,
# check the copy with the integrity checker and compare row counts table by table, then drop the copy.
#
#   scripts/security/backup-drill.sh <database> [--documents <dir>]
#   scripts/security/backup-drill.sh --copy <folder of a daily backup>
#
# --copy restores a stored backup (backend/luax/deploy/openmun-backup.sh) instead of dumping: it checks
# the dump's SHA-256, restores it, and checks every document of the copy against its row and hash.
# Read-only on <database> (pg_dump). The scratch database openmun_drill_<timestamp> and the dump in a
# private temporary folder are removed whatever happens. --documents checks the restored rows against
# that DOCUMENTS_DIR (a full backup is pg_dump plus a copy of DOCUMENTS_DIR taken together).
# Needs Docker access to the PostgreSQL container (CONTAINER, published on DB_PORT; default
# openmun-postgres on 5433) and BACKEND_DIR (default: backend/luax next to this script) with its
# node_modules installed. Prints PASS and exits 0, or what failed and exits 1.
set -uo pipefail

usage="usage: backup-drill.sh <database> [--documents <dir>] | --copy <folder>"
source_db=${1:?$usage}
documents=
copy=
if [ "$source_db" = "--copy" ]; then
  copy=$(cd "${2:?$usage}" && pwd) || exit 2
  documents=$copy/documentos
else
  [ "${2:-}" = "--documents" ] && documents=${3:?--documents needs a folder}
  [[ "$source_db" =~ ^[a-z0-9_]+$ ]] || { echo "FAIL invalid database name"; exit 2; }
fi
here=$(cd "$(dirname "$0")" && pwd)
backend=${BACKEND_DIR:-$here/../../backend/luax}
container=${CONTAINER:-openmun-postgres}
drill=openmun_drill_$(date -u +%Y%m%dt%H%M%S)
work=$(mktemp -d)
chmod 700 "$work"

psql_in() { docker exec -i "$container" sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -At -d "$0"' "$1"; }
cleanup() {
  echo "DROP DATABASE IF EXISTS $drill" | psql_in postgres >/dev/null 2>&1
  rm -rf "$work"
}
trap cleanup EXIT

# Rows per table, in one statement so the whole list comes from one snapshot.
count_rows() {
  psql_in "$1" <<'SQL'
SELECT table_name || '=' || (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name;
SQL
}

if [ -n "$copy" ]; then
  dump=$copy/openmun.dump
  (cd "$copy" && sha256sum --quiet -c SHA256SUMS) || { echo "FAIL the dump of $copy does not match its SHA-256"; exit 1; }
  echo "ok   stored copy: $copy, $(du -h "$dump" | cut -f1)"
else
  dump=$work/source.dump
  started=$(date +%s)
  count_rows "$source_db" >"$work/before.txt" || { echo "FAIL cannot read $source_db"; exit 1; }
  docker exec "$container" sh -c 'pg_dump -U "$POSTGRES_USER" -Fc -d "$0"' "$source_db" >"$dump" \
    || { echo "FAIL pg_dump of $source_db"; exit 1; }
  count_rows "$source_db" >"$work/after.txt"
  echo "ok   dump: $source_db, $(du -h "$dump" | cut -f1), $(($(date +%s) - started)) s"
fi

echo "CREATE DATABASE $drill" | psql_in postgres >/dev/null || { echo "FAIL cannot create $drill"; exit 1; }
restored=$(date +%s)
docker exec -i "$container" sh -c 'pg_restore -U "$POSTGRES_USER" --exit-on-error -d "$0"' "$drill" <"$dump" \
  || { echo "FAIL pg_restore into $drill"; exit 1; }
echo "ok   restore: $drill in $(($(date +%s) - restored)) s"

failures=0
if [ -n "$copy" ]; then
  # The live database has moved on since the copy: show the counts instead of comparing them.
  count_rows "$drill" >"$work/restored.txt"
  echo "ok   restored rows: $(paste -sd' ' "$work/restored.txt")"
elif ! cmp -s "$work/before.txt" "$work/after.txt"; then
  echo "FAIL $source_db changed while it was dumped; run the drill again when it is quiet"
  failures=$((failures + 1))
elif count_rows "$drill" | diff "$work/before.txt" - >"$work/counts.diff"; then
  echo "ok   row counts: $(wc -l <"$work/before.txt") tables identical ($(paste -sd' ' "$work/before.txt"))"
else
  echo "FAIL row counts differ (< source, > restored):"; sed 's/^/  /' "$work/counts.diff"
  failures=$((failures + 1))
fi

# The checker connects as the container's administrator; the password stays in this process's env.
DB_HOST=127.0.0.1 DB_PORT=${DB_PORT:-5433} DB_NAME=$drill \
DB_USER=$(docker exec "$container" printenv POSTGRES_USER) DB_PASSWORD=$(docker exec "$container" printenv POSTGRES_PASSWORD) \
DOCUMENTS_DIR=$documents node "$backend/scripts/check-integrity.js" --env /dev/null ${documents:+--hash} >"$work/integrity.json"
status=$?
# A stored copy may hold files that were waiting for the hourly sweep, or uploaded during the dump: no
# row names them and the sweep deletes them after a restore, so they do not count against the copy.
violations=$(node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  console.log(r.violations.filter(v => !(process.argv[2] && v.check === "document-file-orphan")).length)' "$work/integrity.json" "$copy" 2>/dev/null)
warnings=$(node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); console.log(r.warnings.map(w => w.check + "(" + w.detail.count + ")").join(" ") || "none")' "$work/integrity.json" 2>/dev/null)
if [ "$violations" = 0 ]; then
  echo "ok   integrity of the restored copy: 0 violations; warnings: $warnings"
else
  echo "FAIL integrity of the restored copy (exit $status):"; sed 's/^/  /' "$work/integrity.json" | head -60
  failures=$((failures + 1))
fi

if [ "$failures" -eq 0 ]; then echo PASS; else echo "$failures check(s) failed"; exit 1; fi
