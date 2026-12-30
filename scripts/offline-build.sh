#!/usr/bin/env bash
# Builds a clean copy of the repository with the network disabled, using only the pnpm store
# and the crates vendored in vendor/. Fails if any step needs the network.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

echo "Copying the repository to $work"
(cd "$root" && git ls-files -z --cached --others --exclude-standard | xargs -0 cp --parents -t "$work")

# sudo drops PNPM_HOME, which can change where pnpm looks for its store, so both steps name it.
store="$(pnpm --dir "$work" store path)"

echo "Filling the pnpm store at $store from the lockfile (online)"
pnpm --dir "$work" fetch --frozen-lockfile --store-dir "$store" >/dev/null

echo "Installing the Rust toolchain and targets from rust-toolchain.toml (online)"
(cd "$work" && rustup toolchain install)

# A network namespace needs root; CI runners restrict unprivileged user namespaces.
# setpriv drops back to the calling user so the build output stays removable.
if [ "$(id -u)" -eq 0 ]; then
	isolate=(unshare --net)
else
	isolate=(sudo unshare --net setpriv --reuid="$(id -u)" --regid="$(id -g)" --init-groups)
fi

echo "Installing and building with the network disabled"
"${isolate[@]}" env TURBO_TELEMETRY_DISABLED=1 PATH="$PATH" HOME="$HOME" bash -euo pipefail -c "
	cd '$work'
	pnpm install --offline --frozen-lockfile --store-dir '$store'
	pnpm turbo run build --output-logs=errors-only
	test -f tests/example/dist/index.html
	test -f apps/shell/dist/index.html
	ls tests/example/dist/assets/*.wasm >/dev/null
"
echo "Offline build succeeded"
