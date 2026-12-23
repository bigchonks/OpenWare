//! A store in a folder.

use std::path::PathBuf;
use std::{env, fs, io};

#[derive(Clone, Debug)]
pub(super) struct Place {
    folder: PathBuf,
}

impl Place {
    /// The person's own configuration folder for the tool: `XDG_CONFIG_HOME` or `~/.config`, and
    /// `APPDATA` on Windows.
    pub(super) fn of(tool: &str) -> Place {
        let var = |name| env::var_os(name).filter(|value| !value.is_empty());
        let base = if cfg!(windows) {
            var("APPDATA").map(PathBuf::from)
        } else {
            let home = || var("HOME").map(|home| PathBuf::from(home).join(".config"));
            var("XDG_CONFIG_HOME").map(PathBuf::from).or_else(home)
        };
        Place::in_folder(base.unwrap_or_else(env::temp_dir).join(tool))
    }

    pub(super) fn in_folder(folder: PathBuf) -> Place {
        Place { folder }
    }

    pub(super) fn read(&self, name: &str) -> Option<Vec<u8>> {
        fs::read(self.folder.join(name)).ok()
    }

    /// Written beside the file first, then put in its place at once.
    pub(super) fn write(&self, name: &str, contents: &[u8]) -> io::Result<()> {
        fs::create_dir_all(&self.folder)?;
        let written = self.folder.join(format!(".{name}.{}", std::process::id()));
        fs::write(&written, contents)?;
        fs::rename(&written, self.folder.join(name)).inspect_err(|_| {
            let _ = fs::remove_file(&written);
        })
    }

    pub(super) fn remove(&self, name: &str) -> io::Result<()> {
        match fs::remove_file(self.folder.join(name)) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }

    pub(super) fn names(&self) -> Vec<String> {
        let entries = fs::read_dir(&self.folder).into_iter().flatten().flatten();
        entries
            .filter(|entry| entry.path().is_file())
            .filter_map(|entry| entry.file_name().into_string().ok())
            .collect()
    }
}
