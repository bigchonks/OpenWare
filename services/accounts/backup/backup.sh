#!/usr/bin/env bash
# Backs up the accounts database, encrypted, to the bucket in backup.env (docs/platform.md#backups).
# User files are not backed up. Run it once a day.
set -euo pipefail
umask 077
cd "$(dirname "$(readlink -f "$0")")"
# With a day between backups, what a person deletes is gone from them within 30 days.
KEEP_DAYS=29
dump=$(mktemp -d)
trap 'rm -rf "$dump"' EXIT

rclone() {
	docker run --rm --user "$(id -u):$(id -g)" --env-file backup.env --volume "$dump:/dump:ro" \
		rclone/rclone:1 --config /dev/null "$@"
}

docker run --rm --env-file backup.env postgres:18-alpine \
	sh -c 'pg_dump --format=custom --no-owner --no-privileges "$ACCOUNTS_DATABASE_URL"' > "$dump/accounts"
test -s "$dump/accounts"
rclone copyto /dump/accounts "backups:$(date -u +%F).dump"
rclone delete backups: --min-age "${KEEP_DAYS}d"
echo "Backed up the accounts database: $(stat -c %s "$dump/accounts") bytes"
