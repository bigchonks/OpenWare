#!/usr/bin/env bash
# Packages a native tool for download: its release build for each system this machine can build for,
# in tools/<tool>/dist, with downloads.json listing them. The tool `openware` is the Openware app, whose
# folder is apps/desktop (scripts/openware-package.sh gives it its version and update sites). A system that cannot be built is left out
# and named on standard output; the script fails when none can. The dist folder a run finds is
# removed first, so a run that fails leaves none. Windows needs the x86_64-pc-windows-gnu Rust
# target and the MinGW compiler.
# Usage: scripts/native-package.sh <tool> [windows] [linux]
# Without a system, it packages for both. Every run also builds the tool for the browser
# (scripts/native-web.sh), into the same folder.
# The publisher sets these in the environment; each is compiled into the tool through the
# openware-native crate (packages/native-sdk):
#   OPENWARE_APP_VERSION     the version the tool shows, such as 0.1.47, also written to dist/version.txt
#   OPENWARE_UPDATE_STABLE   the shell origin the tool's Stable update channel reads
#   OPENWARE_UPDATE_PREVIEW  the shell origin its Preview channel reads
#   OPENWARE_UPDATE_PUBLIC_KEY  the public half of the Ed25519 key that signs downloads, as 64 hex
#                         digits, which the tool checks every update against; it needs the version
# Without them the tool reports 0.0.0-dev and offers no updates. Nothing here signs: downloads.json
# lists each file without a signature, and the release service signs them afterwards, so the
# private key is never where a tool's code is compiled.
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
version="${OPENWARE_APP_VERSION:-}"
public_key="${OPENWARE_UPDATE_PUBLIC_KEY:-}"
if [ -n "$version" ] && ! [[ "$version" =~ ^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$ ]]; then
	echo "OPENWARE_APP_VERSION must be major.minor.patch, not $version" >&2
	exit 2
fi
if [ -n "$public_key" ]; then
	[[ "$public_key" =~ ^[0-9a-f]{64}$ ]] || { echo "OPENWARE_UPDATE_PUBLIC_KEY must be 64 lowercase hex digits" >&2; exit 2; }
	[ -n "$version" ] || { echo "OPENWARE_UPDATE_PUBLIC_KEY needs OPENWARE_APP_VERSION: a signature names the version" >&2; exit 2; }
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
	entries+=("{\"os\":\"$system\",\"arch\":\"x86_64\",\"file\":\"$file\",\"size\":$size,\"sha256\":\"$sha\"}")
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
# The same program for the browser: its page goes beside the downloads, and the release entry says
# that the tool opens in the browser too. The Openware app installs programs, so it has none.
if [ "$tool" != openware ]; then
	web="$(mktemp -d)"
	if bash scripts/native-web.sh "$tool" --out "$web"; then
		cp -r "$web/." "$out/"
		echo "browser: packaged the page, $(du -sb "$web" | cut -f1) bytes"
	else
		echo "browser: the build failed"
	fi
	rm -rf "$web"
fi
(IFS=,; printf '[%s]\n' "${entries[*]}") >"$out/downloads.json"
[ -z "$version" ] || echo "$version" >"$out/version.txt"
mv "$out" "$dir/dist"
