#!/usr/bin/env bash
# Serves a built tree for the harness: the shell on $1 and the tools on $2. Waits until both answer.
set -euo pipefail
shell_port="$1"
tools_port="$2"
export VITE_TOOLS_ORIGIN="http://{tool}.tools.localhost:${tools_port}"
(cd apps/shell && exec node_modules/.bin/vite preview --port "$shell_port" --strictPort) >"/w/shell-${shell_port}.log" 2>&1 &
node apps/shell/server/tools-server.ts --port "$tools_port" --shell "http://app.localhost:${shell_port}" >"/w/tools-${tools_port}.log" 2>&1 &
for _ in $(seq 1 100); do
	if curl -fs "http://127.0.0.1:${shell_port}/" >/dev/null && curl -fs "http://127.0.0.1:${tools_port}/health" >/dev/null; then
		exit 0
	fi
	sleep 0.2
done
echo "Servers did not start" >&2
cat "/w/shell-${shell_port}.log" "/w/tools-${tools_port}.log" >&2
exit 1
