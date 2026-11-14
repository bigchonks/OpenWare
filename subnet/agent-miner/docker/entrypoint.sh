#!/bin/sh
# Root only installs pnpm and the browsers' system libraries, in the versions the clone asks for.
# Everything else, the agent and the browsers included, runs as the unprivileged node user.
set -eu

REPO=/home/node/suite
SECRETS=/run/miner.env
MARKER=/var/lib/suite-miner/browser-libraries

fail() {
    echo "miner: $*" >&2
    exit 2
}

as_node() {
    setpriv --reuid=node --regid=node --init-groups env HOME=/home/node "$@"
}

value() {
    sed -n "s/^$1=//p" "$SECRETS" | tail -n 1 | tr -d '\r' | sed "s/^[\"']//; s/[\"']\$//"
}

secrets() {
    [ -f "$SECRETS" ] || fail "no .env file: compose mounts the one in your clone's root folder"
    token=$(value SUITE_DEVSIM_TOKEN)
    server=$(value SUITE_DEVSIM_SERVER)
    [ -n "$token" ] || fail "put SUITE_DEVSIM_TOKEN=<your token> in the .env file in your clone's root folder"
    [ -n "$server" ] || fail "put SUITE_DEVSIM_SERVER=<sim address> in the .env file in your clone's root folder"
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
    as_node git -c "http.extraHeader=Authorization: Bearer $token" fetch -q "${server%/}/git/repo.git" staging
    if cloned && [ -n "$(as_node git status --porcelain)" ]; then
        # The index back to HEAD first: git stash cannot save a file an agent left as intent-to-add.
        as_node git reset -q
        as_node git stash push -q --include-untracked -m "miner container: before update"
    fi
    as_node git checkout -q -B staging FETCH_HEAD
}

pnpm_version() {
    want=$(node -p "require('$REPO/package.json').packageManager.split('@')[1]")
    if [ "$(pnpm --version 2>/dev/null || true)" != "$want" ]; then
        npm install -g --no-fund --no-audit --no-update-notifier --loglevel=error "pnpm@$want"
    fi
}

browser_libraries() {
    playwright="$REPO/node_modules/@playwright/test"
    version=$(node -p "require('$playwright/package.json').version")
    [ "$(cat "$MARKER" 2>/dev/null || true)" = "$version" ] && return
    echo "Installing the system libraries for Playwright $version's browsers"
    mkdir -p "$(dirname "$MARKER")"
    if ! DEBIAN_FRONTEND=noninteractive node "$playwright/cli.js" install-deps chromium firefox webkit \
        >"$MARKER.log" 2>&1; then
        tail -n 40 "$MARKER.log" >&2
        fail "installing the browsers' system libraries failed"
    fi
    echo "$version" >"$MARKER"
}

agent_miner() {
    cd "$REPO/subnet"
    as_node uv run --package suite-agent-miner agent-miner "$@"
}

case "${1:-run}" in
run)
    secrets
    update
    pnpm_version
    agent_miner init
    browser_libraries
    cd "$REPO/subnet"
    exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node .venv/bin/agent-miner run --interface-host 0.0.0.0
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
    exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node "$@"
    ;;
esac
