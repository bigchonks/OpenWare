#!/usr/bin/env bash
# Packages a native tool for download: its release build for each system this machine can build for,
# in tools/<tool>/dist, with downloads.json listing them. The tool `openware` is the Openware app, whose
# folder is apps/desktop (scripts/openware-package.sh gives it its version and update sites). A system that cannot be built is left out
# and named on standard output; the script fails when none can. The dist folder a run finds is
# removed first, so a run that fails leaves none. Windows needs the x86_64-pc-windows-gnu Rust
# target and the MinGW compiler.
# Usage: scripts/native-package.sh <tool> [windows] [linux]
# Without a system, it packages for both.
# The publisher sets these in the environment; each is compiled into the tool through the
# openware-native crate (packages/native-sdk):
#   OPENWARE_APP_VERSION     the version the tool shows, such as 0.1.47, also written to dist/version.txt
#   OPENWARE_UPDATE_STABLE   the shell origin the tool's Stable update channel reads
#   OPENWARE_UPDATE_PREVIEW  the shell origin its Preview channel reads
#   OPENWARE_UPDATE_KEY      the Ed25519 private key file (PEM) that signs each download; it needs the
#                         version, and its public half is compiled in
# Without them the tool reports 0.0.0-dev and offers no updates.
set -euo pipefail
tool="${1:?usage: $0 <tool> [windows] [linux]}"
shift
systems=" ${*:-windows linux} "
wanted() { [[ "$systems" == *" $1 "* ]]; }
cd "$(dirname "$0")/.."
dir="tools/$tool"
[ "$tool" != openware ] || dir="apps/desktop"
manifest="$dir/Cargo.toml"
[ -f "$manifest" ] || { echo "$manifest: no such native tool" >&2; exit 2; }
# Only this run's output is ever in dist: not an earlier run's, and not files that came with the tree.
rm -rf "$dir/dist"
bash scripts/native-vendor.sh
name="$(sed -n '/^\[package\]/,/^\[/s/^name *= *"\(.*\)"/\1/p' "$manifest" | head -1)"
# A tool's id is its folder's name, which the registry checks, and the Openware app's is openware. The signature names it, so it is not
# read from tool.yaml, where quotes or a line ending would change the signed text.
id="$tool"
version="${OPENWARE_APP_VERSION:-}"
key="${OPENWARE_UPDATE_KEY:-}"
if [ -n "$version" ] && ! [[ "$version" =~ ^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$ ]]; then
	echo "OPENWARE_APP_VERSION must be major.minor.patch, not $version" >&2
	exit 2
fi
hex() { od -An -v -tx1 | tr -d ' \n'; }
if [ -n "$key" ]; then
	[ -n "$version" ] || { echo "OPENWARE_UPDATE_KEY needs OPENWARE_APP_VERSION: a signature names the version" >&2; exit 2; }
	[ -f "$key" ] || { echo "$key: no such key file" >&2; exit 2; }
	OPENWARE_UPDATE_PUBLIC_KEY="$(openssl pkey -in "$key" -pubout -outform DER | tail -c 32 | hex)"
	export OPENWARE_UPDATE_PUBLIC_KEY
else
	unset OPENWARE_UPDATE_PUBLIC_KEY
fi
options=(--config "$dir/.cargo/config.toml" --offline --manifest-path "$manifest" --release)
windows_target=x86_64-pc-windows-gnu
out="$dir/dist.new"
rm -rf "$out"
mkdir -p "$out"
entries=()

record() {
	local system="$1" file="$2" size sha
	size="$(stat -c %s "$out/$file")"
	sha="$(sha256sum "$out/$file" | cut -d' ' -f1)"
	local signature=""
	if [ -n "$key" ]; then
		# What the tool checks before it installs an update: this file is this version of this tool.
		# OpenSSL signs Ed25519 from a file only, not from a pipe.
		printf 'openware-update-v1\n%s\n%s\n%s\nx86_64\n%s\n' "$id" "$version" "$system" "$sha" >"$out.message"
		signature="$(openssl pkeyutl -sign -inkey "$key" -rawin -in "$out.message" | hex)"
		rm -f "$out.message"
		[ ${#signature} -eq 128 ] || { echo "$system: signing $file failed" >&2; exit 1; }
		signature=",\"signature\":\"$signature\""
	fi
	entries+=("{\"os\":\"$system\",\"arch\":\"x86_64\",\"file\":\"$file\",\"size\":$size,\"sha256\":\"$sha\"$signature}")
	echo "$system: packaged $file, $size bytes"
}

installed="$(rustup target list --installed)"
if ! wanted windows; then
	:
elif ! grep -qx "$windows_target" <<<"$installed"; then
	echo "windows: skipped, the $windows_target Rust target is not installed"
elif ! command -v x86_64-w64-mingw32-gcc >/dev/null; then
	echo "windows: skipped, the MinGW compiler is not installed"
# Linked as a windowed app, so no console opens beside it.
elif cargo rustc "${options[@]}" --target "$windows_target" --bin "$name" -- -C link-arg=-mwindows; then
	cp "target/native/$windows_target/release/$name.exe" "$out/$tool-windows-x86_64.exe"
	record windows "$tool-windows-x86_64.exe"
else
	echo "windows: the build failed"
fi

if ! wanted linux; then
	:
elif [ "$(uname -sm)" != "Linux x86_64" ]; then
	echo "linux: skipped, this machine is not Linux x86_64"
elif cargo build "${options[@]}" --bin "$name"; then
	# The same binary gives the same archive, and so the same build id.
	tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C target/native/release -cf - "$name" |
		gzip -n >"$out/$tool-linux-x86_64.tar.gz"
	record linux "$tool-linux-x86_64.tar.gz"
else
	echo "linux: the build failed"
fi

if [ ${#entries[@]} -eq 0 ]; then
	rm -rf "$out"
	echo "no system could be built" >&2
	exit 1
fi
(IFS=,; printf '[%s]\n' "${entries[*]}") >"$out/downloads.json"
[ -z "$version" ] || echo "$version" >"$out/version.txt"
mv "$out" "$dir/dist"
