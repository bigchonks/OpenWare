#!/usr/bin/env bash
# Sets up the development sim's sandbox on this machine (docs/devsim.md#sandbox): the user the
# checks' commands run as, the work folder they build and run in, toolchains that user can reach,
# and sandbox.json in the sim's data folder, which turns the sandbox on. Safe to run again.
# Stop the sim before running it and start it again afterwards.
# usage: scripts/devsim-sandbox.sh [--data DIR] [--work DIR] [--user NAME] [--toolchains DIR]
set -euo pipefail

data=/root/.openware-dev/sim
work=/srv/openware-sim
user=openware-sandbox
toolchains=/opt/openware-toolchains
while [ $# -gt 0 ]; do
	case "$1" in
	--data) data="$2"; shift 2 ;;
	--work) work="$2"; shift 2 ;;
	--user) user="$2"; shift 2 ;;
	--toolchains) toolchains="$2"; shift 2 ;;
	*) echo "Unknown option $1" >&2; exit 2 ;;
	esac
done
[ "$(id -u)" -eq 0 ] || { echo "Run this as root." >&2; exit 1; }
[ -d "$data" ] || { echo "No sim data folder at $data." >&2; exit 1; }
data="$(readlink -f "$data")"

# The user: no password, no login shell and no group but its own.
if ! id "$user" >/dev/null 2>&1; then
	useradd --system --user-group --no-create-home --home-dir "$work/home" \
		--shell /usr/sbin/nologin "$user"
fi

# The work folder. The sim writes in it as root, the sandbox user through its group; new folders
# inherit the group.
install -d -o root -g "$user" -m 2770 "$work"
install -d -o "$user" -g "$user" -m 2770 "$work/home" "$work/cache" "$work/full-tests"
printf '[safe]\n\tdirectory = *\n' >"$work/home/.gitconfig"
chown "$user:$user" "$work/home/.gitconfig"

as_user() { setpriv --reuid="$user" --regid="$user" --clear-groups -- "$@"; }

# A toolchain in a folder only root can enter moves to $toolchains, with a link left behind, so
# root's own commands find it where they always did.
move_out() {
	local path="$1" name="$2" real
	[ -e "$path" ] || return 0
	real="$(readlink -f "$path")"
	as_user test -x "$real" && return 0
	install -d -m 755 "$toolchains"
	[ ! -e "$toolchains/$name" ] || { echo "$toolchains/$name exists; move $real by hand." >&2; exit 1; }
	mv "$real" "$toolchains/$name"
	ln -sfn "$toolchains/$name" "$path"
	echo "Moved $real to $toolchains/$name"
}
move_out "${RUSTUP_HOME:-$HOME/.rustup}" rustup
move_out "${CARGO_HOME:-$HOME/.cargo}" cargo
move_out "${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}" ms-playwright

# What the checks build in belongs to the sandbox user and stays writable for its group. Only what
# this run moves here is given so: what the sim made read-only once it was finished, such as a
# base's installed dependencies, stays root's when the script runs again.
give() {
	chown -R "$user:$user" "$@"
	chmod -R g+rwX "$@"
	find "$@" -type d -exec chmod g+s {} +
}
give "$work/home"

# The sim's caches move to the work folder. The owner's drafts stay in the data folder, and a link
# keeps the work folders of checks recorded before the move where the sim looks for them.
if [ -d "$data/cache" ]; then
	for entry in "$data/cache"/*; do
		[ -e "$entry" ] && [ ! -L "$entry" ] || continue
		name="$(basename "$entry")"
		[ "$name" != drafts ] || continue
		if [ -e "$work/cache/$name" ]; then
			echo "$work/cache/$name exists; left $entry where it is." >&2
			continue
		fi
		mv "$entry" "$work/cache/$name"
		give "$work/cache/$name"
	done
	[ -e "$data/cache/work" ] || [ -L "$data/cache/work" ] || ln -s "$work/cache/work" "$data/cache/work"
fi

printf '{"user": "%s", "work": "%s"}\n' "$user" "$work" >"$data/sandbox.json"
chmod 600 "$data/sandbox.json"
echo "The sandbox is set up. Start the sim again: systemctl start openware-devsim"
