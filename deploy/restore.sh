#!/bin/sh
# Replaces the database with a saved copy: sh restore.sh backups/bugreplay-2026-12-30-030000.dump
set -eu
cd "$(dirname "$0")"

file="${1:-}"
if [ ! -f "$file" ]; then
  echo "Name a file from the folder 'backups':" >&2
  ls backups >&2
  exit 1
fi
printf 'This replaces everything in the database with %s. Type "yes": ' "$file"
read -r answer
[ "$answer" = yes ] || exit 1

docker compose stop api worker backup
# In one step: if it fails, the database stays as it was.
docker compose exec -T postgres pg_restore --username=bugreplay --dbname=bugreplay \
  --clean --if-exists --no-owner --single-transaction --exit-on-error <"$file"
docker compose up -d
echo "Restored $file"
