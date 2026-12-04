//! Starts an installed app and shows a folder in the system's file manager.

use std::io;
use std::path::Path;
use std::process::{Child, Command, Stdio};

/// Starts the program at `file` as a program of its own: it keeps running when the Openware app is
/// closed.
pub fn start(file: &Path) -> io::Result<Child> {
    let mut command = Command::new(file);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if let Some(folder) = file.parent() {
        command.current_dir(folder);
    }
    command.spawn()
}

/// Opens `folder` in the system's file manager.
pub fn reveal(folder: &Path) -> io::Result<()> {
    let program = if cfg!(windows) {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    Command::new(program).arg(folder).spawn().map(|_| ())
}
