#!/usr/bin/env bash
# Packages the Suite app (apps/desktop) for download, as scripts/native-package.sh packages a native
# tool: apps/desktop/dist gets one file per system, downloads.json and version.txt.
# Usage: scripts/suite-package.sh [--environments FILE] [--key FILE] [windows] [linux]
#   --environments FILE  the platform's environments, a JSON list as the Workers take it. The
#                        production shell is the Stable update channel, the staging shell Preview.
#   --key FILE           the Ed25519 private key (PEM) that signs each download.
# Without the file the app knows no platform, and without the key it installs nothing: both are
# needed for a build that is released.
# The version is major.minor from apps/desktop/Cargo.toml, then the number of commits that changed
# what the app is built from, as a tool's version is.
set -euo pipefail
cd "$(dirname "$0")/.."
environments=""
key=""
systems=()
while [ $# -gt 0 ]; do
	case "$1" in
		--environments) environments="${2:?--environments needs a file}"; shift 2 ;;
		--key) key="${2:?--key needs a file}"; shift 2 ;;
		windows | linux) systems+=("$1"); shift ;;
		*) echo "usage: $0 [--environments FILE] [--key FILE] [windows] [linux]" >&2; exit 2 ;;
	esac
done

origin() {
	python3 -c 'import json, sys
found = [e["shell_origin"] for e in json.load(open(sys.argv[1])) if e["name"] == sys.argv[2]]
print(found[0] if found else "")' "$environments" "$1"
}
if [ -n "$environments" ]; then
	[ -f "$environments" ] || { echo "$environments: no such file" >&2; exit 2; }
	SUITE_UPDATE_STABLE="$(origin production)"
	SUITE_UPDATE_PREVIEW="$(origin staging)"
	export SUITE_UPDATE_STABLE SUITE_UPDATE_PREVIEW
fi
if [ -n "$key" ]; then
	export SUITE_UPDATE_KEY="$key"
fi

inputs=(apps/desktop packages/native-sdk packages/tool-sdk/styles/theme.json
	apps/shell/src/search-topics.json rust-toolchain.toml
	scripts/native-package.sh scripts/native-vendor.sh scripts/suite-package.sh)
base="$(sed -n '/^\[package\]/,/^\[/s/^version *= *"\([0-9]*\.[0-9]*\).*"/\1/p' apps/desktop/Cargo.toml | head -1)"
count="$(git rev-list --count --first-parent HEAD -- "${inputs[@]}")"
export SUITE_APP_VERSION="$base.$count"
echo "Suite $SUITE_APP_VERSION"
exec bash scripts/native-package.sh suite "${systems[@]}"
