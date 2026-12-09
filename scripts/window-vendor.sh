#!/usr/bin/env bash
# Fills target/window-vendor with the crates the desktop window's Cargo.lock names (apps/window), so
# it builds offline. They are kept apart from target/native-vendor: the native tools' crates are
# what the harness image holds, and the window's web engine bindings are no part of them. Does
# nothing when the lockfile has not changed since the last fill.
# With OPENWARE_WINDOW_VENDOR set to a filled folder, as in the packaging image, it links that folder
# instead of fetching.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/target/window-vendor"
manifest="$root/apps/window/Cargo.toml"
mkdir -p "$root/target"
if [ -n "${OPENWARE_WINDOW_VENDOR:-}" ] && [ -d "$OPENWARE_WINDOW_VENDOR" ]; then
	rm -rf "$dest"
	ln -sfn "$OPENWARE_WINDOW_VENDOR" "$dest"
	exit 0
fi
stamp="$(sha256sum <"${manifest%.toml}.lock" | cut -d' ' -f1)"
if [ -f "$dest/.lockfile" ] && [ "$(cat "$dest/.lockfile")" = "$stamp" ]; then
	exit 0
fi
rm -rf "$dest"
cargo vendor --quiet --locked --config net.offline=false --manifest-path "$manifest" "$dest" >/dev/null
echo "$stamp" >"$dest/.lockfile"
