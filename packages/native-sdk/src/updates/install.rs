//! Downloads a verified update and puts it in the binary's place.

use std::ffi::{OsStr, OsString};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

use flate2::read::GzDecoder;

use super::feed::Download;
use super::verify::Hasher;
use super::{Progress, UpdateError, fetch};

fn failed(what: &str, error: &io::Error) -> UpdateError {
    UpdateError::Install(format!("{what}: {error}"))
}

const DOWNLOAD: &str = "download";
const UPDATE: &str = "update";
const GZIP: [u8; 2] = [0x1f, 0x8b];

/// The running binary's path, read once for the whole process: after an install has put a new
/// file in its place, Linux reports a path that no longer exists.
pub(crate) fn running_binary() -> Option<&'static Path> {
    static NOTED: OnceLock<Option<PathBuf>> = OnceLock::new();
    NOTED
        .get_or_init(|| std::env::current_exe().ok())
        .as_deref()
}

/// A file beside the binary, removed again unless the install keeps it.
pub(crate) struct Scratch(PathBuf);

impl Scratch {
    /// What the name of every scratch file for `purpose` starts with; the process id follows.
    fn prefix(binary: &OsStr, purpose: &str) -> OsString {
        let mut name = binary.to_owned();
        name.push(format!(".{purpose}-"));
        name
    }

    pub(crate) fn beside(target: &Path, purpose: &str) -> Self {
        let mut name = Self::prefix(target.file_name().unwrap_or_default(), purpose);
        name.push(std::process::id().to_string());
        Self(target.with_file_name(name))
    }

    /// Makes the file anew. Whatever has its name is removed first, and the file is never opened
    /// through a link someone put there.
    pub(crate) fn create(&self) -> io::Result<File> {
        let _ = fs::remove_file(&self.0);
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&self.0)
    }
}

/// Removes the scratch files of installs that ended with the app, which had no chance to remove
/// them. A second copy of the app that is installing right now loses its files too: its install
/// fails and its binary stays as it was.
fn remove_leftovers(target: &Path) {
    let Some(binary) = target.file_name() else {
        return;
    };
    let folder = target
        .parent()
        .filter(|folder| !folder.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    let prefixes = [DOWNLOAD, UPDATE].map(|purpose| Scratch::prefix(binary, purpose));
    for entry in entries.flatten() {
        let name = entry.file_name();
        let left_over = prefixes.iter().any(|prefix| {
            name.as_encoded_bytes()
                .strip_prefix(prefix.as_encoded_bytes())
                .is_some_and(|id| !id.is_empty() && id.iter().all(u8::is_ascii_digit))
        });
        if left_over {
            let _ = fs::remove_file(entry.path());
        }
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
    let mut out = file
        .create()
        .map_err(|e| failed("the app's folder cannot be written to", &e))?;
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
fn unpack(archive: &Path, binary: &Scratch) -> Result<(), UpdateError> {
    let unreadable = |e: io::Error| failed("the download could not be unpacked", &e);
    let mut tar = tar::Archive::new(GzDecoder::new(File::open(archive).map_err(unreadable)?));
    for entry in tar.entries().map_err(unreadable)? {
        let mut entry = entry.map_err(unreadable)?;
        if entry.header().entry_type().is_file() {
            let mut out = binary.create().map_err(unreadable)?;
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

/// The first bytes of a file, fewer when it is shorter.
fn start_of(path: &Path) -> io::Result<Vec<u8>> {
    let mut start = Vec::new();
    File::open(path)?.take(4).read_to_end(&mut start)?;
    Ok(start)
}

/// Whether a file that starts with `start` is a program `os` runs. Only Linux and Windows
/// programs are told apart; on any other system every file passes.
pub(crate) fn is_program(start: &[u8], os: &str) -> bool {
    match os {
        "linux" => start.starts_with(b"\x7fELF"),
        "windows" => start.starts_with(b"MZ"),
        _ => true,
    }
}

/// What the file at an install's target is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Place {
    /// The running binary, which is replaced while it runs.
    Running,
    /// Another app's binary, kept by this program, or the place where it will be.
    Copy,
    /// A file of a test's own, which need not be a program.
    StandIn,
}

/// Downloads `download`, checks it and puts it at `target`. The file there stays as it was
/// unless every step passes.
pub(crate) fn install(
    download: &Download,
    tool: &str,
    target: &Path,
    place: Place,
    progress: &mut dyn FnMut(Progress),
) -> Result<(), UpdateError> {
    if place == Place::Copy
        && let Some(folder) = target.parent()
    {
        fs::create_dir_all(folder).map_err(|e| failed("the app's folder could not be made", &e))?;
    }
    remove_leftovers(target);
    let fetched = Scratch::beside(target, DOWNLOAD);
    fetch_to(&fetched, download, tool, progress)?;
    let unpacked = Scratch::beside(target, UPDATE);
    let unreadable = |e: io::Error| failed("the download could not be read", &e);
    // The signature covers the file's bytes and not its address, so the bytes say what it is.
    let binary = if start_of(&fetched.0).map_err(unreadable)?.starts_with(&GZIP) {
        unpack(&fetched.0, &unpacked)?;
        &unpacked.0
    } else {
        &fetched.0
    };
    let checked = place != Place::StandIn;
    if checked && !is_program(&start_of(binary).map_err(unreadable)?, std::env::consts::OS) {
        return Err(UpdateError::Install(
            "the download is not a program for this system".to_owned(),
        ));
    }
    let replacing = |e: io::Error| failed("the app's file could not be replaced", &e);
    make_executable(binary).map_err(replacing)?;
    match place {
        Place::Running => self_replace::self_replace(binary).map_err(replacing),
        Place::Copy | Place::StandIn => fs::rename(binary, target).map_err(replacing),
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
