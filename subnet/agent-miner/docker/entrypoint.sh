#!/bin/sh
# Root only installs pnpm and the browsers' system libraries, in the versions the clone asks for.
# Everything else, the agent and the browsers included, runs as the unprivileged node user.
#
# The node user can change every file in its home folder, the clone included. So root runs only
# programs from the system folders, in a folder of its own, and takes nothing from the clone but
# two version numbers, read as the node user and used only if they are plain versions.
set -eu

SYSTEM_PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
USER_PATH=/home/node/.local/bin:$SYSTEM_PATH
PATH=$SYSTEM_PATH
export PATH

REPO=/home/node/openware
SECRETS=/run/miner.env
MARKER=/var/lib/openware-miner/browser-libraries

fail() {
    echo "miner: $*" >&2
    exit 2
}

as_node() {
    setpriv --reuid=node --regid=node --init-groups env HOME=/home/node PATH="$USER_PATH" "$@"
}

plain_version() {
    case "$1" in
    "" | *[!0-9.]*) return 1 ;;
    esac
    printf '%s\n' "$1" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'
}

value() {
    sed -n "s/^$1=//p" "$SECRETS" | tail -n 1 | tr -d '\r' | sed "s/^[\"']//; s/[\"']\$//"
}

secrets() {
    [ -f "$SECRETS" ] || fail "no .env file: compose mounts the one in your clone's root folder"
    token=$(value OPENWARE_DEVSIM_TOKEN)
    server=$(value OPENWARE_DEVSIM_SERVER)
    [ -n "$token" ] || fail "put OPENWARE_DEVSIM_TOKEN=<your token> in the .env file in your clone's root folder"
    [ -n "$server" ] || fail "put OPENWARE_DEVSIM_SERVER=<sim address> in the .env file in your clone's root folder"
    as_node mkdir -p "$REPO"
    install -o node -g node -m 600 "$SECRETS" "$REPO/.env"
}

cloned() {
    as_node git -C "$REPO" rev-parse -q --verify HEAD >/dev/null 2>&1
}

update() {
    cd "$REPO"
    [ -d .git ] || as_node git init -q
    echo "Fetching the latest staging from $server"
    # The token reaches git through the environment: a command line can be read by other users.
    (
        export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader
        export GIT_CONFIG_VALUE_0="Authorization: Bearer $token"
        as_node git fetch -q "${server%/}/git/repo.git" staging
    )
    if cloned && [ -n "$(as_node git status --porcelain)" ]; then
        # The index back to HEAD first: git stash cannot save a file an agent left as intent-to-add.
        as_node git reset -q
        as_node git stash push -q --include-untracked -m "miner container: before update"
    fi
    as_node git checkout -q -B staging FETCH_HEAD
}

pnpm_version() {
    cd /
    want=$(as_node node -p "require('$REPO/package.json').packageManager.split('@')[1]") ||
        fail "cannot read the pnpm version from the clone's package.json"
    want=${want%%+*}
    plain_version "$want" || fail "the clone's package.json names no plain pnpm version"
    if [ "$(pnpm --version 2>/dev/null || true)" != "$want" ]; then
        npm install -g --no-fund --no-audit --no-update-notifier --loglevel=error "pnpm@$want"
    fi
}

# Playwright comes from the npm registry here, not from the clone's node_modules, which the node
# user can change.
browser_libraries() {
    cd /
    version=$(as_node node -p "require('$REPO/node_modules/@playwright/test/package.json').version") ||
        fail "cannot read the Playwright version from the clone's node_modules"
    plain_version "$version" || fail "the clone's Playwright has no plain version"
    [ "$(cat "$MARKER" 2>/dev/null || true)" = "$version" ] && return
    echo "Installing the system libraries for Playwright $version's browsers"
    mkdir -p "$(dirname "$MARKER")"
    if ! DEBIAN_FRONTEND=noninteractive npx --yes "playwright@$version" install-deps chromium firefox webkit \
        >"$MARKER.log" 2>&1; then
        tail -n 40 "$MARKER.log" >&2
        fail "installing the browsers' system libraries failed; it downloads Playwright $version from the npm registry first"
    fi
    echo "$version" >"$MARKER"
}

agent_miner() {
    cd "$REPO/subnet"
    as_node uv run --package openware-agent-miner agent-miner "$@"
}

case "${1:-run}" in
run)
    secrets
    update
    pnpm_version
    agent_miner init
    browser_libraries
    cd "$REPO/subnet"
    exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node PATH="$USER_PATH" .venv/bin/agent-miner run --interface-host 0.0.0.0
    ;;
agent-miner)
    shift
    secrets
    cloned || update
    case "${1:-}" in
    status) ;;
    check | round | run)
        pnpm_version
        [ ! -d "$REPO/node_modules/@playwright/test" ] || browser_libraries
        ;;
    *) pnpm_version ;;
    esac
    agent_miner "$@"
    ;;
*)
    cd /home/node
    exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node PATH="$USER_PATH" "$@"
    ;;
esac
