#!/bin/sh
# Runs inside the "backup" container: one copy of the database at the start, and then one per day.
set -u
umask 077

while true; do
  file="/backups/bugreplay-$(date -u +%Y-%m-%d-%H%M%S).dump"
  # The name changes only when the copy is complete, so half a copy never looks like a whole one.
  if pg_dump --format=custom --file="$file.part" && mv "$file.part" "$file"; then
    echo "Saved $file"
    find /backups -name 'bugreplay-*.dump' -mtime +7 -delete
  else
    rm -f "$file.part"
    echo "The backup failed" >&2
  fi
  sleep 86400 &
  # Lets the container stop at once instead of waiting for the sleep.
  trap 'exit 0' TERM INT
  wait $!
done
