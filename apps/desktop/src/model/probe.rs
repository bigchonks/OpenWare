//! Asks an installed app which version it is. Every native tool answers `version` on its command
//! line, from the platform's crate.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const LIMIT: Duration = Duration::from_secs(5);
const LONGEST: usize = 40;

/// What the program printed, when it is a version such as `0.1.47` or `0.0.0-dev`.
pub fn as_version(printed: &str) -> Option<String> {
    let line = printed.lines().next()?.trim();
    let plain = |c: char| c.is_ascii_alphanumeric() || c == '.' || c == '-';
    let numbered = line.starts_with(|c: char| c.is_ascii_digit()) && line.contains('.');
    (numbered && line.len() <= LONGEST && line.chars().all(plain)).then(|| line.to_owned())
}

fn command(file: &Path) -> Command {
    let mut command = Command::new(file);
    command
        .arg("version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(NO_WINDOW);
    }
    command
}

/// The version the program at `file` says it is. None when it cannot be started, does not answer
/// within five seconds, when it is ended, or prints something else.
pub fn version_of(file: &Path) -> Option<String> {
    let mut child = command(file).spawn().ok()?;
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
    out.take(1024).read_to_string(&mut printed).ok()?;
    as_version(&printed)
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
