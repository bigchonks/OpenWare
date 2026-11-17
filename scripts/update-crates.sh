#!/usr/bin/env bash
# Brings Cargo.lock and vendor/ in line with the crate versions in the root Cargo.toml. Run it after
# changing [workspace.dependencies]. Needs the network.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"

# Cargo locks the newest versions the running compiler accepts, and rust-toolchain.toml stops choosing
# that compiler once the script has left the repository: carry its choice along.
if command -v rustup >/dev/null; then
	RUSTUP_TOOLCHAIN="$(cd "$root" && rustup show active-toolchain | cut -d' ' -f1)"
	export RUSTUP_TOOLCHAIN
fi

# Run outside the repository, whose Cargo config is offline and only allows the crates already in vendor/.
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"
# --workspace moves only what the changed versions require and leaves every other locked crate alone.
cargo update --workspace --manifest-path "$root/Cargo.toml"
cargo vendor --quiet --locked --manifest-path "$root/Cargo.toml" "$root/vendor" >/dev/null
echo "Cargo.lock and vendor/ match Cargo.toml"
