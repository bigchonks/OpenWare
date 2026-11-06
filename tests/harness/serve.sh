#!/usr/bin/env bash
# Serves a built tree for the harness: the shell on $1 and the tools on $2, through the platform's
# request handlers (services/platform/src/local/server.ts). Waits until both answer.
# In the harness image, the shell also serves the accounts API from its own database, accounts_$1,
# in a Postgres cluster under /tmp that the first call starts. Without Postgres it serves no accounts.
set -euo pipefail
shopt -s inherit_errexit
shell_port="$1"
tools_port="$2"
postgres=/opt/postgres
socket=/tmp/postgres

# Prints the URL of an empty database for this shell, replacing one an earlier call made, and starts
# the cluster from the image's template if it is not running yet.
accounts_database() {
	local name="accounts_${shell_port}"
	if ! "$postgres/bin/pg_ctl" status --pgdata "$socket/data" >/dev/null 2>&1; then
		mkdir -p "$socket"
		[ -d "$socket/data" ] || cp -R "$postgres/template" "$socket/data"
		chmod -R go-rwx "$socket/data"
		if ! "$postgres/bin/pg_ctl" start --pgdata "$socket/data" --log "$socket/log" --wait --silent; then
			cat "$socket/log" >&2
			return 1
		fi
	fi
	local client=(--host "$socket" --username postgres)
	PGOPTIONS="-c client_min_messages=warning" "$postgres/bin/dropdb" "${client[@]}" --if-exists --force "$name"
	"$postgres/bin/createdb" "${client[@]}" "$name"
	echo "postgres://postgres@localhost/${name}?host=${socket}"
}

accounts=()
if [ -x "$postgres/bin/pg_ctl" ] && [ -d "$postgres/template" ]; then
	accounts=(--accounts "$(accounts_database)")
else
	echo "Postgres is not installed, so the shell on port ${shell_port} serves no accounts" >&2
fi

node services/platform/src/local/server.ts --shell-port "$shell_port" --tools-port "$tools_port" "${accounts[@]}" >"/w/platform-${shell_port}.log" 2>&1 &
for _ in $(seq 1 100); do
	if curl -fs "http://127.0.0.1:${shell_port}/health" >/dev/null && curl -fs "http://127.0.0.1:${tools_port}/health" >/dev/null; then
		exit 0
	fi
	sleep 0.2
done
echo "Servers did not start" >&2
cat "/w/platform-${shell_port}.log" >&2
exit 1
