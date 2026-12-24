#!/usr/bin/env bash
# Builds the desktop window (apps/window): the program that every browser tool's desktop version
# is made from. scripts/window-package.sh puts a tool's app after it to make that tool's download.
# Usage: scripts/window-runtime.sh --out DIR [windows] [linux]
# Without a system, it builds for both. DIR gets openware-window-windows-x86_64.exe and
# openware-window-linux-x86_64. A system that cannot be built is left out and named on standard
# output; the script fails when none can. Windows needs the x86_64-pc-windows-gnu Rust target and
# the MinGW compiler, Linux the development files of WebKitGTK 4.1.
# These are compiled into the program through the openware-native crate (packages/native-sdk):
#   OPENWARE_UPDATE_STABLE   the shell origin of the Stable channel: its accounts and updates
#   OPENWARE_UPDATE_PREVIEW  the shell origin of the Preview channel
#   OPENWARE_UPDATE_PUBLIC_KEY  the public half of the Ed25519 key that signs downloads, as 64 hex
#                         digits, which the program checks every update against
# The program has no version of its own: it shows the version of the app that follows it.
set -euo pipefail
out=""
systems=""
while [ $# -gt 0 ]; do
	case "$1" in
		--out) out="${2:?--out needs a folder}"; shift 2 ;;
		windows | linux) systems+=" $1"; shift ;;
		*) echo "usage: $0 --out DIR [windows] [linux]" >&2; exit 2 ;;
	esac
done
[ -n "$out" ] || { echo "usage: $0 --out DIR [windows] [linux]" >&2; exit 2; }
systems=" ${systems:- windows linux} "
wanted() { [[ "$systems" == *" $1 "* ]]; }
mkdir -p "$out"
out="$(cd "$out" && pwd)"
cd "$(dirname "$0")/.."
bash scripts/window-vendor.sh
if [ -n "${OPENWARE_UPDATE_PUBLIC_KEY:-}" ] && ! [[ "$OPENWARE_UPDATE_PUBLIC_KEY" =~ ^[0-9a-f]{64}$ ]]; then
	echo "OPENWARE_UPDATE_PUBLIC_KEY must be 64 lowercase hex digits" >&2
	exit 2
fi
unset OPENWARE_APP_VERSION
options=(--config apps/window/.cargo/config.toml --offline --manifest-path apps/window/Cargo.toml --release)
windows_target=x86_64-pc-windows-gnu
windows_file="$out/openware-window-windows-x86_64.exe"
linux_file="$out/openware-window-linux-x86_64"
built=0

# A Windows download is one file, so the program may need no library beside it when it starts. It
# carries its web engine's loader library, puts it there itself and loads it when it first needs it
# (apps/window/src/loader.c).
alone() {
	! x86_64-w64-mingw32-objdump -p "$1" | grep -qi 'DLL Name: WebView2Loader\.dll'
}

if wanted windows; then
	rm -f "$windows_file"
	if ! rustup target list --installed | grep -qx "$windows_target"; then
		echo "windows: skipped, the $windows_target Rust target is not installed"
	elif ! command -v x86_64-w64-mingw32-gcc >/dev/null; then
		echo "windows: skipped, the MinGW compiler is not installed"
	# Linked as a windowed app, so no console opens beside it.
	elif ! cargo rustc "${options[@]}" --target "$windows_target" --bin openware-window -- -C link-arg=-mwindows; then
		echo "windows: the build failed"
	elif ! alone "target/window/$windows_target/release/openware-window.exe"; then
		echo "windows: the build needs a library beside it to start"
	else
		cp "target/window/$windows_target/release/openware-window.exe" "$windows_file"
		echo "windows: built $windows_file"
		built=1
	fi
fi

if wanted linux; then
	rm -f "$linux_file"
	if [ "$(uname -sm)" != "Linux x86_64" ]; then
		echo "linux: skipped, this machine is not Linux x86_64"
	elif ! pkg-config --exists webkit2gtk-4.1 2>/dev/null; then
		echo "linux: skipped, the development files of WebKitGTK 4.1 are not installed"
	elif cargo build "${options[@]}" --bin openware-window; then
		cp target/window/release/openware-window "$linux_file"
		echo "linux: built $linux_file"
		built=1
	else
		echo "linux: the build failed"
	fi
fi

[ "$built" = 1 ] || { echo "no system could be built" >&2; exit 1; }
