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
WALLETS=/home/node/wallets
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
    subnet=$(value OPENWARE_COORDINATOR_URL)
    if [ -n "$subnet" ]; then
        subnet_settings
        return
    fi
    [ -n "$token" ] || fail "put OPENWARE_DEVSIM_TOKEN=<your token> in the .env file in your clone's root folder"
    [ -n "$server" ] || fail "put OPENWARE_DEVSIM_SERVER=<sim address> in the .env file in your clone's root folder"
    as_node mkdir -p "$REPO"
    install -o node -g node -m 600 "$SECRETS" "$REPO/.env"
}

# The public subnet: the wallet's hotkey and the public half of its coldkey, copied for the node
# user into a wallet folder of its own. Compose mounts those two files and nothing else.
subnet_settings() {
    [ -z "$token$server" ] || fail "the .env file sets both the subnet and a sim: keep one of them"
    repository=$(value OPENWARE_REPOSITORY_URL)
    wallet=$(value OPENWARE_MINER_WALLET_NAME)
    hotkey=$(value OPENWARE_MINER_WALLET_HOTKEY)
    hotkey=${hotkey:-default}
    [ -n "$repository" ] || fail "put OPENWARE_REPOSITORY_URL=<the public repository> in your .env file"
    [ -n "$wallet" ] || fail "put OPENWARE_MINER_WALLET_NAME=<your wallet> in your .env file"
    case "$wallet$hotkey" in
    */* | *..*) fail "the wallet and hotkey names must be plain names" ;;
    esac
    [ -f /run/wallet/hotkey ] && [ -f /run/wallet/coldkeypub.txt ] ||
        fail "the wallet is not mounted: start with compose.subnet.yaml (docs/guides/miner.md)"
    as_node mkdir -p "$REPO" "$WALLETS/$wallet/hotkeys"
    install -o node -g node -m 600 /run/wallet/hotkey "$WALLETS/$wallet/hotkeys/$hotkey"
    install -o node -g node -m 600 /run/wallet/coldkeypub.txt "$WALLETS/$wallet/coldkeypub.txt"
    {
        grep -v '^OPENWARE_MINER_WALLET_PATH=' "$SECRETS" || true
        printf '\nOPENWARE_MINER_WALLET_PATH=%s\n' "$WALLETS"
    } >/run/miner.settings
    install -o node -g node -m 600 /run/miner.settings "$REPO/.env"
}

cloned() {
    as_node git -C "$REPO" rev-parse -q --verify HEAD >/dev/null 2>&1
}

update() {
    cd "$REPO"
    [ -d .git ] || as_node git init -q
    if [ -n "$subnet" ]; then
        branch=main
        echo "Fetching the latest main from $repository"
        as_node git fetch -q "$repository" main
    else
        branch=staging
        echo "Fetching the latest staging from $server"
        # The token reaches git through the environment: a command line can be read by other users.
        (
            export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader
            export GIT_CONFIG_VALUE_0="Authorization: Bearer $token"
            as_node git fetch -q "${server%/}/git/repo.git" staging
        )
    fi
    if cloned && [ -n "$(as_node git status --porcelain)" ]; then
        # The index back to HEAD first: git stash cannot save a file an agent left as intent-to-add.
        as_node git reset -q
        as_node git stash push -q --include-untracked -m "miner container: before update"
    fi
    as_node git checkout -q -B "$branch" FETCH_HEAD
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
