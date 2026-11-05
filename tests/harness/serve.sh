#!/usr/bin/env bash
# Serves a built tree for the harness: the shell on $1 and the tools on $2, through the platform's
# request handlers (services/platform/src/local/server.ts). Waits until both answer.
set -euo pipefail
shell_port="$1"
tools_port="$2"
node services/platform/src/local/server.ts --shell-port "$shell_port" --tools-port "$tools_port" >"/w/platform-${shell_port}.log" 2>&1 &
for _ in $(seq 1 100); do
	if curl -fs "http://127.0.0.1:${shell_port}/health" >/dev/null && curl -fs "http://127.0.0.1:${tools_port}/health" >/dev/null; then
		exit 0
	fi
	sleep 0.2
done
echo "Servers did not start" >&2
cat "/w/platform-${shell_port}.log" >&2
exit 1
