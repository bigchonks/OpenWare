#!/usr/bin/env bash
# Packages the Openware app (apps/desktop) for download: the program with the built site, from
# apps/shell/dist, after it in the same file, as scripts/window-package.sh packages a browser app.
# apps/desktop/dist gets one file per system, downloads.json and version.txt.
# Usage: scripts/openware-package.sh [--environments FILE] [--public-key HEX] [windows] [linux]
#   --environments FILE  the platform's environments, a JSON list as the Workers take it. The
#                        production shell is the Stable update channel, the staging shell Preview.
#   --public-key HEX     the public half of the key the release service signs downloads with, as
#                        64 hex digits: GET /admin/signing-key gives it. The downloads are left
#                        unsigned; publishing them (services/releases/src/local/publish.ts) has the
#                        release service sign them.
# Without the file the app knows no platform, and without the key it installs nothing: both are
# needed for a build that is released.
# The version is major.minor from apps/desktop/Cargo.toml, then the number of commits that changed
# what the app is built from, the site included, as a tool's version is.
set -euo pipefail
cd "$(dirname "$0")/.."
environments=""
public_key=""
systems=()
while [ $# -gt 0 ]; do
	case "$1" in
		--environments) environments="${2:?--environments needs a file}"; shift 2 ;;
		--public-key) public_key="${2:?--public-key needs 64 hex digits}"; shift 2 ;;
		windows | linux) systems+=("$1"); shift ;;
		*) echo "usage: $0 [--environments FILE] [--public-key HEX] [windows] [linux]" >&2; exit 2 ;;
	esac
done

origin() {
	python3 -c 'import json, sys
found = [e["shell_origin"] for e in json.load(open(sys.argv[1])) if e["name"] == sys.argv[2]]
print(found[0] if found else "")' "$environments" "$1"
}
if [ -n "$environments" ]; then
	[ -f "$environments" ] || { echo "$environments: no such file" >&2; exit 2; }
	OPENWARE_UPDATE_STABLE="$(origin production)"
	OPENWARE_UPDATE_PREVIEW="$(origin staging)"
	export OPENWARE_UPDATE_STABLE OPENWARE_UPDATE_PREVIEW
fi
if [ -n "$public_key" ]; then
	export OPENWARE_UPDATE_PUBLIC_KEY="$public_key"
fi

inputs=(apps/desktop apps/window apps/shell packages/native-sdk packages/tool-sdk
	services/platform/src rust-toolchain.toml scripts/window-vendor.sh scripts/openware-package.sh)
base="$(sed -n '/^\[package\]/,/^\[/s/^version *= *"\([0-9]*\.[0-9]*\).*"/\1/p' apps/desktop/Cargo.toml | head -1)"
count="$(git rev-list --count --first-parent HEAD -- "${inputs[@]}")"
export OPENWARE_APP_VERSION="$base.$count"
echo "Openware $OPENWARE_APP_VERSION"

[ -f apps/shell/dist/index.html ] || { echo "apps/shell/dist: the shell is not built" >&2; exit 2; }
wanted=" ${systems[*]:-windows linux} "
dist=apps/desktop/dist
rm -rf "$dist"
bash scripts/window-vendor.sh
options=(--config apps/window/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
	--release --bin openware-desktop)
windows_target=x86_64-pc-windows-gnu
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
entries=()

# The program with the built shell after it, whose launcher it serves to its window.
carry() {
	node services/platform/src/local/window-bundle-cli.ts --tool openware --system "$1" \
		--version "$OPENWARE_APP_VERSION" --out "$out/bundle"
	cat "$2" "$out/bundle" >"$3"
	rm "$out/bundle"
}

record() {
	local system="$1" file="$2" size sha
	size="$(stat -c %s "$out/$file")"
	sha="$(sha256sum "$out/$file" | cut -d' ' -f1)"
	entries+=("{\"os\":\"$system\",\"arch\":\"x86_64\",\"file\":\"$file\",\"size\":$size,\"sha256\":\"$sha\"}")
	echo "$system: packaged $file, $size bytes"
}

if [[ "$wanted" == *" windows "* ]]; then
	# Linked as a windowed app, so no console opens beside it.
	cargo rustc "${options[@]}" --target "$windows_target" -- -C link-arg=-mwindows
	program="target/window/$windows_target/release/openware-desktop.exe"
	# A Windows download is one file, so the program may need no library beside it when it starts.
	if x86_64-w64-mingw32-objdump -p "$program" | grep -qi 'DLL Name: WebView2Loader\.dll'; then
		echo "windows: the build needs a library beside it to start" >&2
		exit 1
	fi
	carry windows "$program" "$out/openware-windows-x86_64.exe"
	record windows openware-windows-x86_64.exe
fi
if [[ "$wanted" == *" linux "* ]]; then
	cargo build "${options[@]}"
	mkdir "$out/linux"
	carry linux target/window/release/openware-desktop "$out/linux/openware-desktop"
	chmod 755 "$out/linux/openware-desktop"
	# The same program gives the same archive, and so the same build id.
	tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C "$out/linux" -cf - openware-desktop |
		gzip -n >"$out/openware-linux-x86_64.tar.gz"
	rm -r "$out/linux"
	record linux openware-linux-x86_64.tar.gz
fi
(IFS=,; printf '[%s]\n' "${entries[*]}") >"$out/downloads.json"
echo "$OPENWARE_APP_VERSION" >"$out/version.txt"
mkdir -p "$dist"
mv "$out"/* "$dist/"
