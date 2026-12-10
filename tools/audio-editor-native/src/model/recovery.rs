//! Autosave for recovery; Skip keeps the work for the next start.

use crate::model::{preferences::Preferences, project::Project, settings};
use std::{fs, path::Path, path::PathBuf};

/// The session's autosave file.
const CURRENT: &str = "current.audioproj";

/// History length and step, and unsaved, to spot changes.
pub type Mark = (usize, usize, bool);

pub fn mark(project: &Project) -> Mark {
    let history = &project.history;
    (history.steps.len(), history.current, project.modified)
}

/// Autosave folder: `folder`, else the Temporary files folder of Preferences, else the tool's
/// (none in tests).
fn folder(folder: Option<&Path>) -> Option<PathBuf> {
    let chosen = || temporary_files().map(PathBuf::from);
    let own = || settings::file().map(|file| file.with_file_name("autosave"));
    folder.map(Path::to_path_buf).or_else(chosen).or_else(own)
}

/// The Temporary files folder of Preferences, unless it is empty.
fn temporary_files() -> Option<String> {
    let preferences = Preferences::default();
    preferences
        .folder("temporaryFilesFolder")
        .map(str::to_string)
}

/// Saves a changed unsaved `project`, else removes it; not if recovering.
pub fn autosave(project: &Project, before: Mark, folder: Option<&Path>) {
    if mark(project) == before {
        return;
    }
    let Some(folder) = self::folder(folder) else {
        return;
    };
    let path = folder.join(CURRENT);
    let kept = match project.modified {
        _ if project.recovering => Ok(()),
        true => fs::create_dir_all(&folder).and_then(|()| fs::write(&path, project.to_file())),
        false => fs::remove_file(&path).or(Ok(())),
    };
    if let Err(error) = kept {
        eprintln!("The work cannot be kept for recovery: {error}");
    }
}

/// The newest autosave file in `folder`.
pub fn offered(folder: Option<&Path>) -> Option<PathBuf> {
    let modified = |path: &PathBuf| fs::metadata(path).and_then(|data| data.modified()).ok();
    let files = fs::read_dir(self::folder(folder)?).ok()?.flatten();
    files.map(|entry| entry.path()).max_by_key(modified)
}

/// The project after `choice`; recover reopens the work, unsaved.
pub fn resolve(choice: &str, folder: Option<&Path>) -> Project {
    let Some(path) = offered(folder) else {
        return Project::default();
    };
    let recovered = fs::read(&path).ok().and_then(|x| Project::from_file(&x));
    let aside = path.with_file_name(format!("kept-{}.audioproj", std::process::id()));
    let done = match choice {
        "skip" if path.ends_with(CURRENT) => fs::rename(&path, aside),
        "skip" => Ok(()),
        _ => fs::remove_file(&path),
    };
    if let Err(error) = done {
        eprintln!("The work to recover cannot be changed: {error}");
    }
    match recovered.filter(|_| choice == "recover") {
        Some(project) => Project {
            modified: true,
            ..project
        },
        None => Project::default(),
    }
}

/// Removes the session's autosave file.
pub fn close() {
    if let Some(folder) = folder(None) {
        let _ = fs::remove_file(folder.join(CURRENT));
    }
}
