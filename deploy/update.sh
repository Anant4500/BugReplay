#!/bin/sh
# Installs the version that was released on GitHub. Safe to run every few minutes: without a new version,
# nothing happens.
set -eu
cd "$(dirname "$0")"

docker compose pull --quiet
docker compose up -d --remove-orphans
# Old versions would fill the disk.
docker image prune --force >/dev/null
