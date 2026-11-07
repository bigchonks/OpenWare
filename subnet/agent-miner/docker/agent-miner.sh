#!/bin/sh
# `docker compose exec miner agent-miner <command>`: runs in the running miner's clone, as node.
set -eu
cd /home/node/suite/subnet
if [ ! -x .venv/bin/agent-miner ]; then
    echo "agent-miner: not set up yet; start the miner with docker compose up -d first" >&2
    exit 2
fi
if [ "$(id -u)" = 0 ]; then
    exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node .venv/bin/agent-miner "$@"
fi
exec .venv/bin/agent-miner "$@"
