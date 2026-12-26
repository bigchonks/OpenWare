//! The switch in front of every small bug in a native tool, in the copy the mutation tester makes
//! (../native.ts). A crate of its own, so that it alone can be compiled for speed: audio code asks
//! its switches millions of times a second.
#![forbid(unsafe_code)]

use std::env::var;
use std::fs::OpenOptions;
use std::io::Write;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};

/// More bugs than a tool can have. ../native.ts counts on it.
const MOST: usize = 1 << 18;

/// What `ON` holds until the environment is read, and while the switches are only noted. Both are
/// larger than any bug's number.
const UNREAD: u32 = u32::MAX;
const NOTING: u32 = u32::MAX - 1;

/// The number of the bug that is on, or 0.
static ON: AtomicU32 = AtomicU32::new(UNREAD);

static NOTED: [AtomicBool; MOST] = [const { AtomicBool::new(false) }; MOST];

/// Whether bug `id` is on. Never inlined: the code of a tool is compiled without optimisation, and
/// there a call to this function is quicker than its steps.
#[inline(never)]
pub fn on(id: u32) -> bool {
    let on = ON.load(Relaxed);
    on == id || (on >= NOTING && first(on, id))
}

/// Reads the environment when no switch has yet, and notes bug `id` when that is what this run is for.
#[cold]
fn first(mut on: u32, id: u32) -> bool {
    if on == UNREAD {
        let number = || var("OPENWARE_MUTANT").ok()?.parse().ok();
        on = match var("OPENWARE_REACH") {
            Ok(_) => NOTING,
            Err(_) => number().unwrap_or(0),
        };
        ON.store(on, Relaxed);
    }
    if on == NOTING && !NOTED[id as usize].swap(true, Relaxed) {
        note(id).expect("the file OPENWARE_REACH names takes the switches passed");
    }
    on == id
}

/// Adds a line to the file that other processes of the same test may be adding to as well.
fn note(id: u32) -> std::io::Result<()> {
    let path = var("OPENWARE_REACH").unwrap_or_default();
    let mut file = OpenOptions::new().append(true).create(true).open(path)?;
    file.write_all(format!("{id}\n").as_bytes())
}
