//! A program the tests install in place of a real app. Asked for its version it gives the one
//! `STAND_IN_VERSION` names, as an app gives its own. As a browser app's desktop version does,
//! it writes an icon to the file it is asked to draw one in, and it keeps the channel it is told
//! to follow in the file `channel` beside itself, which it gives back when asked, and how it
//! updates in the file `updates`. Started any other way it notes its own path and its arguments in the file `STAND_IN_STARTED` names, and
//! ends at once.

use std::io::Write;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let asked: Vec<&str> = args.iter().map(String::as_str).collect();
    let version = std::env::var("STAND_IN_VERSION").ok();
    let program = std::env::current_exe().unwrap_or_default();
    let channel = program.with_file_name("channel");
    match (asked.as_slice(), version) {
        (["version"], Some(version)) => {
            // Whoever asked has gone when the line cannot be written, and nothing is left to do.
            let _ = writeln!(std::io::stdout(), "{version}");
        }
        (["version"], None) => {}
        (["icon", file], _) => {
            if std::fs::write(file, b"icon").is_err() {
                std::process::exit(1);
            }
        }
        (["channel"], _) => {
            let kept = std::fs::read_to_string(&channel).unwrap_or_default();
            let kept = if kept.is_empty() {
                "stable"
            } else {
                kept.trim()
            };
            let _ = writeln!(std::io::stdout(), "{kept}");
        }
        (["channel", name @ ("stable" | "preview")], _) => {
            if std::fs::write(&channel, name).is_err() {
                std::process::exit(1);
            }
        }
        (["updates", choice], _) => {
            if std::fs::write(program.with_file_name("updates"), choice).is_err() {
                std::process::exit(1);
            }
        }
        (["channel", ..], _) => std::process::exit(2),
        _ => {
            let Some(log) = std::env::var_os("STAND_IN_STARTED") else {
                return;
            };
            let line = format!("{} {}\n", program.display(), args.join(" "));
            let opened = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(log);
            if let Ok(mut log) = opened {
                let _ = log.write_all(line.as_bytes());
            }
        }
    }
}
