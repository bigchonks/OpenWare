#!/usr/bin/env bash
# Fills target/native-vendor with the crates that the native tools' Cargo.lock files name, and those of
# the platform's crate for native tools in packages/native-sdk and of the Openware app in apps/desktop, so
# they build offline (see
# tools/<tool>/.cargo/config.toml). With OPENWARE_NATIVE_VENDOR set to a filled folder, as in
# the harness sandbox image, it links that folder instead of fetching. Does nothing when the lockfiles
# have not changed since the last fill.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/target/native-vendor"
mkdir -p "$root/target"

if [ -n "${OPENWARE_NATIVE_VENDOR:-}" ] && [ -d "$OPENWARE_NATIVE_VENDOR" ]; then
	ln -sfn "$OPENWARE_NATIVE_VENDOR" "$dest"
	exit 0
fi

shopt -s nullglob
manifests=("$root"/tools/*/Cargo.toml)
[ ${#manifests[@]} -gt 0 ] || exit 0
manifests+=("$root"/packages/native-sdk/Cargo.toml)
[ ! -f "$root/apps/desktop/Cargo.toml" ] || manifests+=("$root"/apps/desktop/Cargo.toml)
stamp="$(cat "${manifests[@]/%.toml/.lock}" | sha256sum | cut -d' ' -f1)"
if [ -f "$dest/.lockfiles" ] && [ "$(cat "$dest/.lockfiles")" = "$stamp" ]; then
	exit 0
fi

sync=()
for manifest in "${manifests[@]:1}"; do sync+=(--sync "$manifest"); done
rm -rf "$dest"
cargo vendor --quiet --locked --config net.offline=false --manifest-path "${manifests[0]}" "${sync[@]}" "$dest" >/dev/null
echo "$stamp" >"$dest/.lockfiles"
