#!/usr/bin/env bash
# Fills target/native-vendor with the crates that the native tools' Cargo.lock files name, and those of
# the platform's crate for native tools in packages/native-sdk and of the Openware app in apps/desktop, so
# they build offline (see
# tools/<tool>/.cargo/config.toml). With OPENWARE_NATIVE_VENDOR set to a filled folder, as in
# the harness sandbox image, it links that folder instead of fetching. Does nothing when the lockfiles
# have not changed since the last fill: those crates stay, even when they have become read-only.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/target/native-vendor"
mkdir -p "$root/target"

shopt -s nullglob
manifests=("$root"/tools/*/Cargo.toml)
stamp=""
if [ ${#manifests[@]} -gt 0 ]; then
	manifests+=("$root"/packages/native-sdk/Cargo.toml)
	[ ! -f "$root/apps/desktop/Cargo.toml" ] || manifests+=("$root"/apps/desktop/Cargo.toml)
	stamp="$(cat "${manifests[@]/%.toml/.lock}" | sha256sum | cut -d' ' -f1)"
	if [ -f "$dest/.lockfiles" ] && [ "$(cat "$dest/.lockfiles")" = "$stamp" ]; then
		bash "$root/scripts/native-vendor-patch.sh" "$dest"
		exit 0
	fi
fi

if [ -n "${OPENWARE_NATIVE_VENDOR:-}" ] && [ -d "$OPENWARE_NATIVE_VENDOR" ]; then
	rm -rf "$dest"
	ln -s "$OPENWARE_NATIVE_VENDOR" "$dest"
	bash "$root/scripts/native-vendor-patch.sh" "$dest"
	exit 0
fi
[ -n "$stamp" ] || exit 0

sync=()
for manifest in "${manifests[@]:1}"; do sync+=(--sync "$manifest"); done
rm -rf "$dest"
cargo vendor --quiet --locked --config net.offline=false --manifest-path "${manifests[0]}" "${sync[@]}" "$dest" >/dev/null
bash "$root/scripts/native-vendor-patch.sh" "$dest"
echo "$stamp" >"$dest/.lockfiles"
