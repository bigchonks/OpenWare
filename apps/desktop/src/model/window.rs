//! A browser app's desktop version: the desktop window with the app inside it, which the
//! platform releases as the app's own download. It installs as any desktop app does. Afterwards
//! the Openware app has the program draw its menu icon and tells it which channel to follow.

use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use openware_native::updates::Channel;

const LIMIT: Duration = Duration::from_secs(5);

/// Where an installed browser app's menu icon is kept.
pub fn icon_file(folder: &Path) -> PathBuf {
    folder.join(if cfg!(windows) {
        "icon.ico"
    } else {
        "icon.png"
    })
}

/// Runs `program` with `args` and no window of its own. False when it cannot be started, fails,
/// or has not ended within five seconds, when it is ended.
fn ask(program: &Path, args: &[&OsStr]) -> bool {
    let mut command = Command::new(program);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(NO_WINDOW);
    }
    let Ok(mut child) = command.spawn() else {
        return false;
    };
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Ok(None) if started.elapsed() < LIMIT => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return false;
            }
        }
    }
}

/// Has the window at `program` write its app's icon into the app's folder, for its entry in the
/// application menu. None when it does not.
pub fn icon(program: &Path) -> Option<PathBuf> {
    let icon = icon_file(program.parent()?);
    let _ = std::fs::remove_file(&icon);
    let drawn = ask(program, &[OsStr::new("icon"), icon.as_os_str()]);
    (drawn && icon.is_file()).then_some(icon)
}

/// Tells the window at `program` which channel to follow: the website its account is on, and
/// where its updates come from. False when the program did not take it.
pub fn follow(program: &Path, channel: Channel) -> bool {
    ask(
        program,
        &[OsStr::new("channel"), OsStr::new(channel.as_str())],
    )
}

/// Tells the window at `program` whether to install its updates by itself.
pub fn keep_updated(program: &Path, automatic: bool) -> bool {
    let word = openware_window::program::updates_word(automatic);
    ask(program, &[OsStr::new("updates"), OsStr::new(word)])
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A script the tests install as a window. It writes `icon` to the file it is asked to draw its
    /// icon in, and notes what it is told in `channel` and `updates` beside
    /// itself.
    #[cfg(unix)]
    pub(crate) fn stand_in(file: &Path) {
        use std::os::unix::fs::PermissionsExt;
        let script = "#!/bin/sh\ncase \"$1\" in\n  icon) echo icon > \"$2\" ;;\n  channel|updates) echo \"$2\" > \"$(dirname \"$0\")/$1\" ;;\n  *) exit 2 ;;\nesac\n";
        std::fs::write(file, script).unwrap();
        std::fs::set_permissions(file, std::fs::Permissions::from_mode(0o755)).unwrap();
        // A file another thread's new process still holds open for writing cannot be started yet.
        for _ in 0..200 {
            if Command::new(file).status().is_ok() {
                return;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    fn folder(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("openware-window-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn a_file_that_is_no_program_draws_no_icon_and_follows_no_channel() {
        let folder = folder("none");
        let program = folder.join("not-a-program");
        std::fs::write(&program, b"text").unwrap();
        assert_eq!(icon(&program), None);
        assert!(!follow(&program, Channel::Preview));
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn the_program_is_asked_for_its_icon_and_told_its_channel() {
        let folder = folder("asked");
        let program = folder.join("app");
        stand_in(&program);
        assert_eq!(icon(&program), Some(folder.join("icon.png")));
        assert!(follow(&program, Channel::Preview));
        let told = std::fs::read_to_string(folder.join("channel")).unwrap();
        assert_eq!(told.trim(), "preview");
        // A program that refuses what it is asked changes nothing for the caller.
        assert!(!ask(&program, &[OsStr::new("other")]));
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
