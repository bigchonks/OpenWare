#!/usr/bin/env bash
# Builds a native tool for the browser: its page, script and WebAssembly, in the folder --out names.
# The program is the one the desktop runs, compiled for
# wasm32-unknown-unknown; packages/tool-sdk/src/native starts it in the page and connects it to Openware.
# Usage: scripts/native-web.sh <tool> --out DIR
# Needs the wasm32-unknown-unknown Rust target, the wasm-bindgen version of the tool's Cargo.lock,
# clang, wasm-ld and wasi-libc for crates written in C, and the workspace's node_modules. It works
# without a network. The tool's .cargo/config.toml says how those crates are compiled.
set -euo pipefail
usage() { echo "usage: $0 <tool> --out DIR" >&2; exit 2; }
[ $# -eq 3 ] && [ "$2" = --out ] || usage
tool="$1"
mkdir -p "$3"
out="$(cd "$3" && pwd)"
cd "$(dirname "$0")/.."
manifest="tools/$tool/Cargo.toml"
[ -f "$manifest" ] || { echo "$manifest: no such native tool" >&2; exit 2; }
bash scripts/native-vendor.sh
name="$(sed -n '/^\[package\]/,/^\[/s/^name *= *"\(.*\)"/\1/p' "$manifest" | head -1)"
wanted="$(sed -n '/^name = "wasm-bindgen"$/{n;s/^version = "\(.*\)"/\1/p}' "tools/$tool/Cargo.lock")"
installed="$(wasm-bindgen --version | cut -d' ' -f2)"
[ "$wanted" = "$installed" ] || {
	echo "wasm-bindgen $installed is installed; tools/$tool/Cargo.lock needs $wanted" >&2
	exit 1
}
target=wasm32-unknown-unknown
# The C library for crates written in C. A page has no system for it to call, so what would call one
# comes from the platform's own file; the linker takes from the rest only what is used. Exporting
# __wasm_call_ctors keeps it from running the library's start and end around each call of the page.
mkdir -p target/native
# The name changes with the file, so that Cargo links the program again.
libc="target/native/web-libc-$(sha256sum packages/native-sdk/web/libc.c | cut -c1-16).o"
clang --target="$target" -isystem /usr/include/wasm32-wasi -D__wasi__ -O2 -Wall -Werror \
	-c packages/native-sdk/web/libc.c -o "$libc"
# Small before fast: the person waits for the download. strip would drop what wasm-bindgen reads.
CARGO_PROFILE_RELEASE_OPT_LEVEL=s CARGO_PROFILE_RELEASE_STRIP=debuginfo cargo rustc \
	--config "tools/$tool/.cargo/config.toml" --offline --locked --manifest-path "$manifest" \
	--release --target "$target" --bin "$name" -- \
	-Clink-arg="$PWD/$libc" -Clink-arg=/usr/lib/wasm32-wasi/libc.a -Clink-arg=--export=__wasm_call_ctors
program="target/native/$target/release/$name.wasm"
# What a crate still asks of a system would keep the page from starting, so it fails here instead.
node -e '
	const program = new WebAssembly.Module(require("node:fs").readFileSync(process.argv[1]));
	const asked = WebAssembly.Module.imports(program).filter(({ module }) => /^(env|wasi)/.test(module));
	for (const { module, name } of asked) console.error(`The program imports ${name} of ${module}, which a page does not have`);
	process.exit(asked.length === 0 ? 0 : 1);
' "$program"
node packages/tool-build/src/native-page.ts \
	"tools/$tool" "$program" "$out"
