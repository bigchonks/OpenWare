#!/usr/bin/env bash
# Installs the wasm-bindgen CLI at the exact version Cargo.lock uses.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
version="$(grep -A1 '^name = "wasm-bindgen"$' "$root/Cargo.lock" | sed -n 's/^version = "\(.*\)"$/\1/p')"
if [ "$(wasm-bindgen --version 2>/dev/null | cut -d' ' -f2)" = "$version" ]; then
	echo "wasm-bindgen $version already installed"
	exit 0
fi
# Run outside the repository, whose Cargo config only allows vendored crates.
(cd "$(mktemp -d)" && cargo install wasm-bindgen-cli --version "$version" --locked)
