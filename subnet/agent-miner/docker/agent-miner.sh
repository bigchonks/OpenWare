#!/bin/sh
# `docker compose exec miner agent-miner <command>`: runs in the running miner's clone, as node.
# Root finds its own programs in the system folders only; the node user's folder, where Claude
# Code is, is on the path of the node user alone. A caller that is the node user already keeps the
# path it came with, such as what Claude Code's own shell added, for the programs the command starts.
set -eu
SYSTEM_PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
USER_FOLDER=/home/node/.local/bin
CALLER_PATH=${PATH:-$SYSTEM_PATH}
PATH=$SYSTEM_PATH
export PATH
cd /home/node/openware/subnet
if [ ! -x .venv/bin/agent-miner ]; then
    echo "agent-miner: not set up yet; start the miner with docker compose up -d first" >&2
    exit 2
fi
if [ "$(id -u)" = 0 ]; then
    exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node PATH="$USER_FOLDER:$SYSTEM_PATH" .venv/bin/agent-miner "$@"
fi
case ":$CALLER_PATH:" in
*":$USER_FOLDER:"*) PATH=$CALLER_PATH ;;
*) PATH=$USER_FOLDER:$CALLER_PATH ;;
esac
exec .venv/bin/agent-miner "$@"
