#!/usr/bin/env bash
# Daily backup of OpenMUN: the PostgreSQL database and the committee documents, taken together.
# Installed on LUAX as /usr/local/bin/openmun-backup and run by openmun-backup.timer. How to install
# it, check it and restore a copy: docs/COPIAS_DE_SEGURIDAD.md.
#
#   openmun-backup            take a copy, verify it, then delete the ones past retention
#   openmun-backup --status   one line on the last good copy; exits 1 if it is old or the last run failed
#
# A copy is a folder $BACKUP_DIR/<UTC time>/ with openmun.dump, its SHA256SUMS and documentos/. It only
# gets that name once verified, so a folder with a date for a name is always a complete copy. A
# failed run deletes nothing old, leaves FAILED.txt there and exits 1 (systemd marks the unit failed).
#
# Read-only on the database and on the documents. The settings below exist for rehearsals.
set -euo pipefail
export LC_ALL=C
umask 077

CONTAINER=${CONTAINER:-openmun-postgres}
DB_NAME=${DB_NAME:-openmun}
DB_USER=${DB_USER:-openmun_admin}
DOCUMENTS_DIR=${DOCUMENTS_DIR:-/home/ubuntu/openMUN/documentos}
BACKUP_DIR=${BACKUP_DIR:-/home/ubuntu/openmun-backups/daily}
# Older copies go, except the newest KEEP_MIN: after weeks of failures there is still something left.
KEEP_DAYS=${KEEP_DAYS:-30}
KEEP_MIN=${KEEP_MIN:-7}
# Free disk that a copy must leave, above the 2 GB the backend itself keeps for uploads.
MIN_FREE_MB=${MIN_FREE_MB:-4096}
# --status complains past this age: a day plus some margin.
MAX_AGE_HOURS=${MAX_AGE_HOURS:-26}

stamp() { date -u -d "${1:-now}" +%Y%m%dT%H%M%SZ; }
# Finished copies, oldest first. Anything else in the folder is never listed, so never deleted.
copies() {
  local dir
  for dir in "$BACKUP_DIR"/*/; do
    dir=${dir%/}
    dir=${dir##*/}
    if [[ $dir =~ ^[0-9]{8}T[0-9]{6}Z$ ]]; then echo "$dir"; fi
  done
}

if [ "${1:-}" = --status ]; then
  last=$(copies | tail -n 1)
  if [ -e "$BACKUP_DIR/FAILED.txt" ]; then
    echo "openMUN backup FAILED: $(cat "$BACKUP_DIR/FAILED.txt") Last good copy: ${last:-none}"
  elif [ -z "$last" ]; then
    echo "openMUN backup FAILED: there is no copy in $BACKUP_DIR"
  elif [[ $last < $(stamp "$MAX_AGE_HOURS hours ago") ]]; then
    echo "openMUN backup FAILED: the last copy is old ($last); see: systemctl status openmun-backup.timer"
  else
    echo "openMUN backup ok: $last"
    exit 0
  fi
  exit 1
fi
[ $# -eq 0 ] || { echo "usage: openmun-backup [--status]" >&2; exit 2; }

mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || { echo "another backup is running" >&2; exit 1; }

now=$(stamp)
partial=$BACKUP_DIR/.partial-$now
step="starting"
finish() {
  local status=$?
  [ "$status" -ne 0 ] || return 0
  rm -rf "$partial"
  echo "$now, while $step. Details: journalctl -u openmun-backup" >"$BACKUP_DIR/FAILED.txt"
  echo "FAILED while $step" >&2
}
trap finish EXIT
# A run cut short by a reboot leaves its unfinished folder behind.
rm -rf "$BACKUP_DIR"/.partial-*
previous=$(copies | tail -n 1)
mkdir -p "$partial/documentos"

step="dumping database $DB_NAME"
docker exec "$CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc >"$partial/openmun.dump"

step="checking that the dump can be read"
docker exec -i "$CONTAINER" pg_restore --list <"$partial/openmun.dump" >"$partial/contents"
grep -q 'TABLE DATA public conferencias ' "$partial/contents"
# --list reads only the table of contents and accepts a dump with its data cut off. This reads it all.
docker exec -i "$CONTAINER" pg_restore -f /dev/null <"$partial/openmun.dump"
rm "$partial/contents"
(cd "$partial" && sha256sum openmun.dump >SHA256SUMS)

# After the dump, never before: a document's file is stored before its row and deleted after it, so
# this order gives every row in the dump its file. Stored files never change (a new version is a new
# file), so one that the previous copy already has is hard-linked to it and takes no extra space.
step="reading the documents in $DOCUMENTS_DIR"
find "$DOCUMENTS_DIR" -name .tmp -prune -o -type f -printf '%s %P\n' >"$partial/files"
bytes=0
: >"$partial/new"
while read -r size file; do
  mkdir -p "$partial/documentos/$(dirname "$file")"
  old=$BACKUP_DIR/$previous/documentos/$file
  if [ -n "$previous" ] && [ -f "$old" ] && [ "$(stat -c %s "$old")" = "$size" ]; then
    ln "$old" "$partial/documentos/$file"
  else
    echo "$file" >>"$partial/new"
    bytes=$((bytes + size))
  fi
done <"$partial/files"

step="checking free disk space (the copy needs $((bytes / 1048576)) MB and must leave $MIN_FREE_MB MB)"
free=$(df --output=avail -B1 "$BACKUP_DIR" | tail -n 1)
[ $((free - bytes)) -ge $((MIN_FREE_MB * 1048576)) ]

step="copying the documents"
while read -r file; do
  # Someone may delete a document while the copy runs; any other error is a failure.
  cp "$DOCUMENTS_DIR/$file" "$partial/documentos/$file" || [ ! -e "$DOCUMENTS_DIR/$file" ]
done <"$partial/new"
total=$(wc -l <"$partial/files")
new=$(wc -l <"$partial/new")
rm "$partial/files" "$partial/new"

step="saving the copy to disk"
sync -f "$partial"
mv -T "$partial" "$BACKUP_DIR/$now"

step="deleting copies older than $KEEP_DAYS days"
cutoff=$(stamp "$KEEP_DAYS days ago")
copies | head -n "-$KEEP_MIN" | while read -r name; do
  if [[ $name < $cutoff ]]; then rm -rf "${BACKUP_DIR:?}/$name"; fi
done

rm -f "$BACKUP_DIR/FAILED.txt"
echo "ok $BACKUP_DIR/$now: dump $(stat -c %s "$BACKUP_DIR/$now/openmun.dump") bytes, $total documents ($new new), $(copies | wc -l) copies kept"
