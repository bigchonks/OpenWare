//! The system's file dialogs and its disk.

use super::Ask;
use std::path::{Path, PathBuf};
use std::{env, fs, io, io::Write};

/// The system's dialog holds the program until the person answers, so the answer is here at once.
pub(super) struct Picking(Option<Vec<PathBuf>>);

impl Picking {
    pub(super) fn of(chosen: Option<Vec<PathBuf>>) -> Picking {
        Picking(Some(chosen.unwrap_or_default()))
    }

    pub(super) fn poll(&mut self) -> Option<Vec<PathBuf>> {
        self.0.take()
    }
}

fn dialog(ask: &Ask) -> rfd::FileDialog {
    let mut dialog = rfd::FileDialog::new();
    if !ask.title.is_empty() {
        dialog = dialog.set_title(&ask.title);
    }
    for (name, extensions) in &ask.kinds {
        dialog = dialog.add_filter(name, extensions);
    }
    if let Some(name) = &ask.any {
        dialog = dialog.add_filter(name, &["*"]);
    }
    if let Some(folder) = &ask.folder {
        dialog = dialog.set_directory(folder);
    }
    if !ask.name.is_empty() {
        dialog = dialog.set_file_name(&ask.name);
    }
    dialog
}

pub(super) fn open(ask: &Ask) -> Picking {
    Picking::of(match ask.several {
        true => dialog(ask).pick_files(),
        false => dialog(ask).pick_file().map(|path| vec![path]),
    })
}

pub(super) fn save(ask: &Ask) -> Picking {
    Picking::of(dialog(ask).save_file().map(|path| vec![path]))
}

pub(super) fn folder(ask: &Ask) -> Picking {
    Picking::of(dialog(ask).pick_folder().map(|path| vec![path]))
}

pub(super) fn read(path: &Path) -> io::Result<Vec<u8>> {
    fs::read(path)
}

pub(super) fn write(path: &Path, contents: &[u8]) -> io::Result<()> {
    fs::write(path, contents)
}

pub(super) fn size(path: &Path) -> io::Result<u64> {
    Ok(fs::metadata(path)?.len())
}

pub(super) fn append(path: &Path, contents: &[u8]) -> io::Result<()> {
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?;
    file.write_all(contents)
}

pub(super) fn is_folder(path: &Path) -> bool {
    path.is_dir()
}

pub(super) fn create_folder(path: &Path) -> io::Result<()> {
    fs::create_dir_all(path)
}

pub(super) fn home() -> PathBuf {
    let home = env::var_os("HOME").or_else(|| env::var_os("USERPROFILE"));
    home.map_or_else(env::temp_dir, PathBuf::from)
}
