//! Asks an installed app's program about itself. Every native tool answers `version` and `mcp` on
//! its command line, from the platform's crate.

use std::io::{Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use openware_window::bundle::is_app_id;
use serde_json::{Value, json};

const LIMIT: Duration = Duration::from_secs(5);
/// The most that is read of an answer: less than a pipe holds, so no program waits to be read.
const MOST: u64 = 32 * 1024;
const LONGEST: usize = 40;

/// What the program printed, when it is a version such as `0.1.47` or `0.0.0-dev`.
pub fn as_version(printed: &str) -> Option<String> {
    let line = printed.lines().next()?.trim();
    let plain = |c: char| c.is_ascii_alphanumeric() || c == '.' || c == '-';
    let numbered = line.starts_with(|c: char| c.is_ascii_digit()) && line.contains('.');
    (numbered && line.len() <= LONGEST && line.chars().all(plain)).then(|| line.to_owned())
}

/// Runs the program at `file` with one argument and `input`, and gives the start of what it
/// printed. None when it cannot be started, or has not ended within five seconds, when it is ended.
fn ask(file: &Path, argument: &str, input: &str) -> Option<String> {
    let mut command = Command::new(file);
    command
        .arg(argument)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(NO_WINDOW);
    }
    let mut child = command.spawn().ok()?;
    if let Some(mut given) = child.stdin.take() {
        // A program that reads nothing may have ended already.
        let _ = given.write_all(input.as_bytes());
    }
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if started.elapsed() < LIMIT => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let mut printed = String::new();
    let out = child.stdout.take()?;
    out.take(MOST).read_to_string(&mut printed).ok()?;
    Some(printed)
}

/// The version the program at `file` says it is, or None when it does not say.
pub fn version_of(file: &Path) -> Option<String> {
    as_version(&ask(file, "version", "")?)
}

/// The name a native tool keeps its agent files under, as its server gives it. It need not be the
/// app's id.
pub fn agent_name_of(file: &Path) -> Option<String> {
    let hello = json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": "2025-06-18", "capabilities": {},
        "clientInfo": {"name": "openware", "version": openware_native::version()}}});
    let printed = ask(file, "mcp", &format!("{hello}\n"))?;
    let answer: Value = serde_json::from_str(printed.lines().next()?).ok()?;
    let name = answer["result"]["serverInfo"]["name"].as_str()?;
    is_app_id(name).then(|| name.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_dotted_numbers_with_an_optional_suffix() {
        assert_eq!(as_version("0.1.47\n").as_deref(), Some("0.1.47"));
        assert_eq!(
            as_version("  0.0.0-dev  \nmore").as_deref(),
            Some("0.0.0-dev")
        );
        for other in [
            "",
            "version 1.2.3",
            "12",
            "1.2.3 beta",
            "usage: app FILE...",
            &format!("1.{}", "2".repeat(60)),
        ] {
            assert_eq!(as_version(other), None, "{other}");
        }
    }

    #[test]
    fn a_file_that_is_no_program_has_no_version() {
        let file = std::env::temp_dir().join(format!("openware-probe-{}", std::process::id()));
        std::fs::write(&file, b"text").unwrap();
        assert_eq!(version_of(&file), None);
        std::fs::remove_file(&file).unwrap();
        assert_eq!(version_of(&file), None);
    }
}
