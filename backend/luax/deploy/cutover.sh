# Usage: MODE=rehearsal|production RELEASE=<dir> bash cutover.sh   (archive at /tmp/openmun-release.tgz)
set -euo pipefail
umask 077
MODE=${MODE:?}
TS=$(date -u +%Y%m%dT%H%M%SZ)
ROOT=/home/ubuntu/openMUN/releases
REL=$ROOT/${RELEASE:?}
PG="docker exec -u postgres openmun-postgres psql -v ON_ERROR_STOP=1 -U openmun_admin"
mkdir -p /home/ubuntu/openmun-backups
BACKUP=$(mktemp -d /home/ubuntu/openmun-backups/cutover-$MODE.XXXXXXXX)
log() { printf '[%s] %s\n' "$(date -u +%T)" "$*"; }

if [ "$MODE" = production ]; then DB=openmun; PORT=3005; NAME=openmun-backend; else DB=openmun_rehearsal_${TS,,}; PORT=3007; NAME=openmun-rehearsal; fi
# Committee documents live outside the release folders so every release keeps them. A rehearsal gets
# its own folder: its database is thrown away, and the hourly sweep deletes files no row names.
if [ "$MODE" = production ]; then DOCS=/home/ubuntu/openMUN/documentos; else DOCS=/home/ubuntu/openMUN/documentos-ensayo-${TS,,}; fi

if [ ! -d "$REL" ]; then
  log "building release $REL"
  mkdir -p "$REL"
  cp -a $ROOT/candidate.Nh8VJgTV/node_modules "$REL/"
  tar -xzf /tmp/openmun-release.tgz -C "$REL"
fi
grep -vE '^(PORT|DB_NAME|ALLOWED_ORIGINS|TRUST_LOCAL_PROXY|DOCUMENTS_DIR)=' $ROOT/candidate.Nh8VJgTV/.env > "$REL/.env"
printf 'PORT=%s\nDB_NAME=%s\nALLOWED_ORIGINS=https://openmun.app,https://www.openmun.app,https://pruebas.openmun.app\n' "$PORT" "$DB" >> "$REL/.env"
printf 'DOCUMENTS_DIR=%s\n' "$DOCS" >> "$REL/.env"
# Nginx is the only way in and overwrites X-Forwarded-For with the client address (below). Without
# this every person signs in from 127.0.0.1 and one budget of failed PINs locks out the whole venue.
printf 'TRUST_LOCAL_PROXY=true\n' >> "$REL/.env"
chmod 600 "$REL/.env"

if [ "$MODE" = production ]; then
  log "freezing legacy writes"
  pm2 stop comites-app >/dev/null
  sleep 1
  if curl -s -o /dev/null --max-time 2 http://127.0.0.1:3000/; then echo "legacy still answering"; exit 1; fi
fi

log "SQLite backup -> $BACKUP"
python3 - "$BACKUP/legacy.sqlite" <<'PY'
import sqlite3, sys
from contextlib import closing
with closing(sqlite3.connect("file:/home/ubuntu/comites/data/openmun.db?mode=ro", uri=True)) as s, closing(sqlite3.connect(sys.argv[1])) as b:
    s.backup(b)
    assert b.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
    assert b.execute("PRAGMA foreign_key_check").fetchone() is None
    for t in ("conferencias","comites","avisos","checklist_staff"):
        print(t, b.execute(f"select count(*) from {t}").fetchone()[0])
PY

if [ "$MODE" = production ]; then
  log "pg_dump current $DB"
  docker exec -u postgres openmun-postgres pg_dump -U openmun_admin -d openmun -Fc > "$BACKUP/postgres-before.dump"
  log "stopping previous new-backend releases"
  pm2 delete openmun-backend >/dev/null 2>&1 || true
  pm2 stop openmun-candidate >/dev/null 2>&1 || true
  $PG -d postgres -c "ALTER DATABASE openmun RENAME TO openmun_pre_cutover_${TS,,}"
fi
(cd "$BACKUP" && sha256sum * > SHA256SUMS)
# The new database starts without documents: files already in DOCUMENTS_DIR belong to rows of the
# database just renamed, and the hourly sweep would delete them. Keep them with the backups instead.
if [ "$MODE" = production ] && [ -n "$(ls -A "$DOCS" 2>/dev/null)" ]; then
  log "moving existing documents to $BACKUP/documentos-before"
  mv "$DOCS" "$BACKUP/documentos-before"
fi
mkdir -p "$DOCS/.tmp"
chmod 700 "$DOCS" "$DOCS/.tmp"

log "creating $DB"
$PG -d postgres -c "CREATE DATABASE $DB OWNER openmun_admin" -c "REVOKE ALL ON DATABASE $DB FROM PUBLIC" -c "GRANT CONNECT ON DATABASE $DB TO openmun_app"

cd "$REL"
set -a; . ./.env; set +a
export MIGRATION_DB_USER=openmun_admin
export MIGRATION_DB_PASSWORD=$(grep -E '^DB_PASSWORD=' /home/ubuntu/openMUN/.env | cut -d= -f2-)
log "migrating"
node src/db/migrate.js
docker exec -i -u postgres openmun-postgres psql -v ON_ERROR_STOP=1 -U openmun_admin -d "$DB" < src/db/app-grants.sql
log "importing (twice, second must be a no-op)"
node src/db/import-sqlite.js "$BACKUP/legacy.sqlite"
node src/db/import-sqlite.js "$BACKUP/legacy.sqlite"
$PG -d "$DB" -Atc "select 'conferencias', count(*) from conferencias union all select 'comites', count(*) from comites union all select 'checklist', count(*) from checklist_staff union all select 'schema', max(version) from openmun_schema_versions"

log "starting $NAME on $PORT"
pm2 delete "$NAME" >/dev/null 2>&1 || true
env -i PATH="$PATH" HOME="$HOME" NODE_ENV=production HOST=127.0.0.1 PORT="$PORT" \
  pm2 start "$REL/server.js" --name "$NAME" --cwd "$REL" --kill-timeout 20000 --max-memory-restart 1G --restart-delay 2000 >/dev/null
for i in $(seq 1 20); do curl -fsS "http://127.0.0.1:$PORT/readyz" && break; sleep 1; done; echo
ss -ltn | grep ":$PORT "

if [ "$MODE" = production ]; then
  log "switching nginx"
  CONF=/etc/nginx/sites-enabled/default
  sudo cp "$CONF" "$BACKUP/nginx-default.conf"
  curl -fsS https://www.cloudflare.com/ips-v4 > "$BACKUP/cf4"; curl -fsS https://www.cloudflare.com/ips-v6 > "$BACKUP/cf6"
  { while read -r ip; do [ -n "$ip" ] && echo "set_real_ip_from $ip;"; done < <(cat "$BACKUP/cf4"; echo; cat "$BACKUP/cf6"); echo "real_ip_header CF-Connecting-IP;"; } | sudo tee /etc/nginx/conf.d/cloudflare-realip.conf >/dev/null
  sudo python3 - "$CONF" <<'PY'
import sys, re
p = sys.argv[1]; s = open(p).read()
s = s.replace("proxy_pass http://localhost:3000;", "proxy_pass http://127.0.0.1:3005;", 1)
if "X-Forwarded-For" not in s:
    s = s.replace("proxy_set_header Host $host;", "proxy_set_header Host $host;\n        proxy_set_header X-Forwarded-For $remote_addr;\n        proxy_set_header X-Forwarded-Proto https;\n        proxy_read_timeout 120s;", 1)
# The backend trusts one proxy hop (TRUST_LOCAL_PROXY=true): never pass on what the client sent.
s = re.sub(r"proxy_set_header\s+X-Forwarded-For\s+[^;]+;", "proxy_set_header X-Forwarded-For $remote_addr;", s)
# Committee document uploads carry the file as the body (study guides up to 25 MB): only that route
# accepts up to 30 MB. It goes right before the location that proxies to the backend.
if "location ~ ^/api/comites/[^/]+/documentos$" not in s:
    block = [
        "# Committee documents: the upload body is the file itself (study guides up to 25 MB).",
        "location ~ ^/api/comites/[^/]+/documentos$ {",
        "    client_max_body_size 30m;",
        "    proxy_pass http://127.0.0.1:3005;",
        "    proxy_set_header Host $host;",
        "    proxy_set_header X-Forwarded-For $remote_addr;",
        "    proxy_set_header X-Forwarded-Proto https;",
        "    proxy_read_timeout 120s;",
        "}",
    ]
    at = s.find("proxy_pass http://127.0.0.1:3005;")
    start = s.rfind("location", 0, at) if at >= 0 else -1
    if start < 0:
        print("WARNING: no location proxies to 127.0.0.1:3005; add the documents location of deploy/pruebasapi.nginx.conf by hand", file=sys.stderr)
    else:
        line = s.rfind(chr(10), 0, start) + 1
        indent = s[line:start]
        s = s[:line] + "".join(indent + text + chr(10) for text in block) + chr(10) + s[line:]
open(p, "w").write(s)
PY
  sudo nginx -t
  sudo systemctl reload nginx
  # A 2 MB upload without a session must reach the backend (401), not stop at Nginx's default 1 MB (413).
  head -c 2000000 /dev/zero > "$BACKUP/upload-probe.bin"
  code=$(curl -sk -o /dev/null -w '%{http_code}' --resolve api.openmun.app:443:127.0.0.1 -X POST \
    -H 'Content-Type: application/pdf' --data-binary @"$BACKUP/upload-probe.bin" https://api.openmun.app/api/comites/probe/documentos || true)
  rm -f "$BACKUP/upload-probe.bin"
  if [ "$code" = 401 ]; then log "document uploads reach the backend"; else log "WARNING: document upload probe answered $code, expected 401: check client_max_body_size"; fi
  pm2 save >/dev/null
fi
log "done. backups in $BACKUP"
