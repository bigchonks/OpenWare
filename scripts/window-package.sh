#!/usr/bin/env bash
# Packages a browser tool's desktop version: the desktop window (apps/window) with the built shell
# and the tool's built app after it in one file, which then runs without a connection. The
# downloads go into tools/<tool>/dist beside the app, with downloads.json and version.txt, as
# scripts/native-package.sh leaves a native tool's. What an earlier run left there is removed
# first, so a run that fails leaves no download. Nothing is compiled here unless the desktop
# window has not been built yet.
# Usage: scripts/window-package.sh <tool> [windows] [linux]
# Without a system, it packages for both. A system that cannot be packaged is left out and named
# on standard output; the script fails when none can. Needs tools/<tool>/dist and apps/shell/dist.
# The publisher sets these in the environment:
#   OPENWARE_APP_VERSION     the version the download shows, such as 0.1.47
#   (nothing signs here: downloads.json lists each file without a signature, and the release
#   service signs them afterwards)
#   OPENWARE_WINDOW_RUNTIME  a folder that holds the desktop window as scripts/window-runtime.sh
#                         leaves it. Without it the script builds the window into
#                         target/window/runtime, with OPENWARE_UPDATE_STABLE and OPENWARE_UPDATE_PREVIEW
#                         as that script reads them.
set -euo pipefail
tool="${1:?usage: $0 <tool> [windows] [linux]}"
shift
chosen=("$@")
systems=" ${*:-windows linux} "
wanted() { [[ "$systems" == *" $1 "* ]]; }
cd "$(dirname "$0")/.."
dist="tools/$tool/dist"
windows_file="$tool-windows-x86_64.exe"
linux_file="$tool-linux-x86_64.tar.gz"
written=("$windows_file" "$linux_file" downloads.json version.txt)
# Whatever has these names is no download of this run: an earlier run's, or a file the tool's own
# build brought along. They go before anything can fail.
for name in "${written[@]}"; do rm -f "$dist/$name"; done
[ -f "$dist/index.html" ] || { echo "$dist: no built browser app" >&2; exit 2; }
[ -f apps/shell/dist/index.html ] || { echo "apps/shell/dist: the shell is not built" >&2; exit 2; }
version="${OPENWARE_APP_VERSION:-0.0.0}"
if ! [[ "$version" =~ ^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$ ]]; then
	echo "OPENWARE_APP_VERSION must be major.minor.patch, not $version" >&2
	exit 2
fi

runtime="${OPENWARE_WINDOW_RUNTIME:-}"
if [ -z "$runtime" ]; then
	runtime=target/window/runtime
	bash scripts/window-runtime.sh --out "$runtime" "${chosen[@]}" || true
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
entries=()

bundle() {
	local leave=(--leave-out agent.mjs)
	for name in "${written[@]}"; do leave+=(--leave-out "$name"); done
	node services/platform/src/local/window-bundle-cli.ts \
		--tool "$tool" --system "$1" --version "$version" --out "$work/bundle" "${leave[@]}"
}

record() {
	local system="$1" file="$2" size sha
	size="$(stat -c %s "$work/$file")"
	sha="$(sha256sum "$work/$file" | cut -d' ' -f1)"
	entries+=("{\"os\":\"$system\",\"arch\":\"x86_64\",\"file\":\"$file\",\"size\":$size,\"sha256\":\"$sha\"}")
	echo "$system: packaged $file, $size bytes"
}

if ! wanted windows; then
	:
elif [ ! -f "$runtime/openware-window-windows-x86_64.exe" ]; then
	echo "windows: skipped, the desktop window is not built for it"
elif bundle windows; then
	cat "$runtime/openware-window-windows-x86_64.exe" "$work/bundle" >"$work/$windows_file"
	record windows "$windows_file"
else
	echo "windows: the app could not be bundled"
fi

if ! wanted linux; then
	:
elif [ ! -f "$runtime/openware-window-linux-x86_64" ]; then
	echo "linux: skipped, the desktop window is not built for it"
elif bundle linux; then
	mkdir "$work/linux"
	cat "$runtime/openware-window-linux-x86_64" "$work/bundle" >"$work/linux/$tool"
	chmod 755 "$work/linux/$tool"
	# The same program gives the same archive, and so the same build id.
	tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C "$work/linux" -cf - "$tool" |
		gzip -n >"$work/$linux_file"
	record linux "$linux_file"
else
	echo "linux: the app could not be bundled"
fi

if [ ${#entries[@]} -eq 0 ]; then
	echo "no system could be packaged" >&2
	exit 1
fi
(IFS=,; printf '[%s]\n' "${entries[*]}") >"$work/downloads.json"
echo "$version" >"$work/version.txt"
for name in "${written[@]}"; do
	[ ! -f "$work/$name" ] || mv "$work/$name" "$dist/$name"
done
