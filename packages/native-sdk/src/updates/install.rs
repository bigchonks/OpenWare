//! Downloads a verified update and puts it in the binary's place.

use std::ffi::OsString;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::Command;

use flate2::read::GzDecoder;

use super::feed::Download;
use super::verify::Hasher;
use super::{Progress, UpdateError, fetch};

fn failed(what: &str, error: &io::Error) -> UpdateError {
    UpdateError::Install(format!("{what}: {error}"))
}

/// A file beside the binary, removed again unless the install keeps it.
struct Scratch(PathBuf);

impl Scratch {
    fn beside(target: &Path, purpose: &str) -> Self {
        let mut name = target.file_name().map(OsString::from).unwrap_or_default();
        name.push(format!(".{purpose}-{}", std::process::id()));
        Self(target.with_file_name(name))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// Saves the download beside the binary and checks its size and SHA-256.
fn fetch_to(
    file: &Scratch,
    download: &Download,
    tool: &str,
    progress: &mut dyn FnMut(Progress),
) -> Result<(), UpdateError> {
    let mut out =
        File::create(&file.0).map_err(|e| failed("the app's folder cannot be written to", &e))?;
    let mut hasher = Hasher::default();
    let mut received = 0u64;
    fetch::download(&download.url, tool, &mut |chunk| {
        received += chunk.len() as u64;
        if received > download.size {
            return Err(UpdateError::Checksum);
        }
        hasher.update(chunk);
        out.write_all(chunk)
            .map_err(|e| failed("the download could not be saved", &e))?;
        progress(Progress {
            received,
            total: download.size,
        });
        Ok(())
    })?;
    out.sync_all()
        .map_err(|e| failed("the download could not be saved", &e))?;
    if received != download.size || hasher.hex() != download.sha256 {
        return Err(UpdateError::Checksum);
    }
    Ok(())
}

/// Writes the one program a `.tar.gz` download holds to `binary`.
fn unpack(archive: &Path, binary: &Path) -> Result<(), UpdateError> {
    let unreadable = |e: io::Error| failed("the download could not be unpacked", &e);
    let mut tar = tar::Archive::new(GzDecoder::new(File::open(archive).map_err(unreadable)?));
    for entry in tar.entries().map_err(unreadable)? {
        let mut entry = entry.map_err(unreadable)?;
        if entry.header().entry_type().is_file() {
            let mut out = File::create(binary).map_err(unreadable)?;
            io::copy(&mut entry, &mut out).map_err(unreadable)?;
            return out.sync_all().map_err(unreadable);
        }
    }
    Err(UpdateError::Install(
        "the download holds no program".to_owned(),
    ))
}

#[cfg(unix)]
fn make_executable(path: &Path) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o755))
}

#[cfg(not(unix))]
fn make_executable(_path: &Path) -> io::Result<()> {
    Ok(())
}

/// Downloads `download`, checks it and puts it at `target`: the running binary, or with
/// `stand_in` a file of the test's own. The binary stays as it was unless every step passes.
pub(crate) fn install(
    download: &Download,
    tool: &str,
    target: &Path,
    stand_in: bool,
    progress: &mut dyn FnMut(Progress),
) -> Result<(), UpdateError> {
    let fetched = Scratch::beside(target, "download");
    fetch_to(&fetched, download, tool, progress)?;
    let unpacked = Scratch::beside(target, "update");
    let packed = download.url.ends_with(".tar.gz") || download.url.ends_with(".tgz");
    let binary = if packed {
        unpack(&fetched.0, &unpacked.0)?;
        &unpacked.0
    } else {
        &fetched.0
    };
    let replacing = |e: io::Error| failed("the app's file could not be replaced", &e);
    make_executable(binary).map_err(replacing)?;
    if stand_in {
        fs::rename(binary, target).map_err(replacing)
    } else {
        self_replace::self_replace(binary).map_err(replacing)
    }
}

/// Starts the binary at `exe` with this process's arguments, then ends this process.
pub(crate) fn restart(exe: &Path) -> Result<(), UpdateError> {
    Command::new(exe)
        .args(std::env::args_os().skip(1))
        .spawn()
        .map_err(|e| failed("the new version could not be started", &e))?;
    std::process::exit(0)
}

pub(crate) fn open_in_browser(url: &str) -> Result<(), UpdateError> {
    let mut command = if cfg!(windows) {
        let mut command = Command::new("rundll32");
        command.arg("url.dll,FileProtocolHandler");
        command
    } else if cfg!(target_os = "macos") {
        Command::new("open")
    } else {
        Command::new("xdg-open")
    };
    command
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| failed("the browser could not be opened", &e))
}
