//! A program the tests install in place of a real app. Asked for its version it gives the one
//! `STAND_IN_VERSION` names, as an app gives its own; started any other way it ends at once.

use std::io::Write;

fn main() {
    let asked = std::env::args().nth(1);
    let version = std::env::var("STAND_IN_VERSION").ok();
    if let (Some("version"), Some(version)) = (asked.as_deref(), version) {
        // Whoever asked has gone when the line cannot be written, and nothing is left to do.
        let _ = writeln!(std::io::stdout(), "{version}");
    }
}
