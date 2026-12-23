#!/usr/bin/env bash
# Makes the errno crate compile for a browser page, in a folder that `cargo vendor` filled. vorbis_rs,
# which writes Ogg Vorbis files, needs the crate, and it refuses a system without a C errno. There the
# last error becomes a number of the crate's own; every other system keeps the crate as it was
# published. Does nothing to a folder that has the change already or has no errno crate.
# scripts/native-vendor.sh runs it, and whatever else fills such a folder has to.
# Usage: scripts/native-vendor-patch.sh DIR
set -euo pipefail
[ $# -eq 1 ] || { echo "usage: $0 DIR" >&2; exit 2; }
shopt -s nullglob
for file in "$1"/errno/src/sys.rs "$1"/errno-*/src/sys.rs; do
	grep -q 'compile_error!' "$file" || continue
	[ -w "$file" ] || { echo "$file cannot be changed: tools will not compile for a browser" >&2; continue; }
	before="$(sha256sum "$file" | cut -d' ' -f1)"
	cat >"$file" <<'RUST'
//! The last error of a system without an `errno`, such as a browser page. Openware's
//! scripts/native-vendor-patch.sh put this in place of a compile error.

use crate::Errno;
use core::sync::atomic::{AtomicI32, Ordering};

static LAST: AtomicI32 = AtomicI32::new(0);

pub fn with_description<F, T>(err: Errno, callback: F) -> T
where
    F: FnOnce(Result<&str, Errno>) -> T,
{
    callback(Err(err))
}

pub const STRERROR_NAME: &str = "strerror";

pub fn errno() -> Errno {
    Errno(LAST.load(Ordering::Relaxed))
}

pub fn set_errno(Errno(new): Errno) {
    LAST.store(new, Ordering::Relaxed);
}
RUST
	after="$(sha256sum "$file" | cut -d' ' -f1)"
	# Cargo checks each file of a vendored crate against this list.
	sed -i "s/$before/$after/" "${file%src/sys.rs}.cargo-checksum.json"
done
