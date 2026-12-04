//! Hands an address to the person's own browser.

use std::io;
use std::process::{Command, Stdio};

/// Debug builds write the address to the file this names and open nothing, for the tests.
const TEST_FILE: &str = "OPENWARE_WINDOW_OPENED";

/// Opens `address` in the system's browser. Only an address of the web is ever given to it.
pub fn open(address: &str) -> io::Result<()> {
    if !address.starts_with("https://") && !address.starts_with("http://") {
        return Err(io::Error::other("not an address of the web"));
    }
    if cfg!(debug_assertions)
        && let Some(file) = std::env::var_os(TEST_FILE).filter(|file| !file.is_empty())
    {
        use std::io::Write;
        let mut file = std::fs::File::options()
            .create(true)
            .append(true)
            .open(file)?;
        return writeln!(file, "{address}");
    }
    let mut command = if cfg!(windows) {
        let mut command = Command::new("rundll32");
        command.arg("url.dll,FileProtocolHandler");
        command
    } else {
        Command::new("xdg-open")
    };
    command
        .arg(address)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
}
