//! Lists every small bug of a native tool: one line of JSON for each, in the order of the source.
//! Usage: rust-bugs <the tool's folder>
//!
//! It only reads. ../native.ts gives each bug its number and puts it behind its switch.
#![forbid(unsafe_code)]

mod bugs;
mod files;

use std::error::Error;
use std::fmt::Write;
use std::path::Path;

fn main() -> Result<(), Box<dyn Error>> {
    let folder = std::env::args().nth(1).ok_or("name the tool's folder")?;
    let folder = Path::new(&folder);
    for file in files::of_session(folder)? {
        let path = file.path.strip_prefix(folder)?.to_string_lossy();
        for bug in bugs::of(&file.source, &file.syntax) {
            println!(
                r#"{{"kind":{},"file":{},"line":{},"column":{},"start":{},"end":{},"text":{}}}"#,
                quoted(bug.kind),
                quoted(&path),
                bug.line,
                bug.column,
                bug.range.start,
                bug.range.end,
                quoted(&bug.text),
            );
        }
    }
    Ok(())
}

/// `text` as JSON has it.
fn quoted(text: &str) -> String {
    let mut out = String::from('"');
    for letter in text.chars() {
        match letter {
            '"' | '\\' => out.extend(['\\', letter]),
            '\0'..' ' => write!(out, "\\u{:04x}", letter as u32).expect("a string takes any text"),
            _ => out.push(letter),
        }
    }
    out + "\""
}
