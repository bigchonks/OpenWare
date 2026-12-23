//! Autosave for recovery; Skip keeps the work for the next start.

use crate::model::{preferences::Preferences, project::Project, settings};
use openware_native::clock;
use openware_native::store::Store;

/// What the names of all work kept for recovery begin with.
const WORK: &str = "autosave-";

/// The session's own work.
const CURRENT: &str = "autosave-current.audioproj";

/// History length and step, and unsaved, to spot changes.
pub type Mark = (usize, usize, bool);

pub fn mark(project: &Project) -> Mark {
    let history = &project.history;
    (history.steps.len(), history.current, project.modified)
}

/// Where work is kept: the Temporary files folder of Preferences, else the tool's own store (none
/// in tests).
fn store() -> Option<Store> {
    let preferences = Preferences::default();
    let chosen = preferences.folder("temporaryFilesFolder");
    chosen.map(Store::in_folder).or_else(settings::store)
}

/// Saves a changed unsaved `project`, else removes it; not if recovering.
pub fn autosave(project: &Project, before: Mark) {
    if mark(project) == before || project.recovering {
        return;
    }
    let Some(store) = store() else {
        return;
    };
    let kept = match project.modified {
        true => store.write(CURRENT, &project.to_file()),
        false => store.remove(CURRENT),
    };
    if let Err(error) = kept {
        eprintln!("The work cannot be kept for recovery: {error}");
    }
}

/// The name of the newest work in `store`: the last session's own, else the last one skipped,
/// whose name ends with the time.
fn newest(store: &Store) -> Option<String> {
    let mut names = store.names();
    names.retain(|name| name.starts_with(WORK));
    let current = names.iter().position(|name| name == CURRENT);
    match current {
        Some(at) => Some(names.swap_remove(at)),
        None => names.pop(),
    }
}

/// Whether there is work to recover.
pub fn offered() -> bool {
    store().is_some_and(|store| newest(&store).is_some())
}

/// The project after `choice`; recover reopens the work, unsaved.
pub fn resolve(choice: &str) -> Project {
    match store() {
        Some(store) => resolve_in(&store, choice),
        None => Project::default(),
    }
}

/// As resolve, with the work in `store`.
fn resolve_in(store: &Store, choice: &str) -> Project {
    let Some(name) = newest(store) else {
        return Project::default();
    };
    let work = store.read(&name).unwrap_or_default();
    let done = match choice {
        "skip" if name == CURRENT => set_aside(store, &work),
        "skip" => Ok(()),
        _ => store.remove(&name),
    };
    if let Err(error) = done {
        eprintln!("The work to recover cannot be changed: {error}");
    }
    match Project::from_file(&work).filter(|_| choice == "recover") {
        Some(project) => Project {
            modified: true,
            ..project
        },
        None => Project::default(),
    }
}

/// Keeps `work` under a name of its own, so that the session's work does not replace it.
fn set_aside(store: &Store, work: &[u8]) -> std::io::Result<()> {
    let aside = format!("{WORK}kept-{:015}.audioproj", clock::now().as_millis());
    store.write(&aside, work)?;
    store.remove(CURRENT)
}

/// Removes the session's own work.
pub fn close() {
    if let Some(store) = store() {
        let _ = store.remove(CURRENT);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::project::Track;

    #[test]
    fn skipped_work_is_offered_again_after_newer_work_is_recovered() {
        let folder = std::env::temp_dir().join(format!("recovery-{}", std::process::id()));
        let store = Store::in_folder(&folder);
        store.write("settings.json", b"{}").unwrap();
        assert_eq!(newest(&store), None);
        let mut project = Project::default();
        for name in ["old", "new"] {
            project.tracks = vec![Track::new(name, 10, vec![vec![0.5]])];
            store.write(CURRENT, &project.to_file()).unwrap();
            if name == "old" {
                assert!(resolve_in(&store, "skip").tracks.is_empty());
            }
        }
        for name in ["new", "old"] {
            let recovered = resolve_in(&store, "recover");
            assert_eq!(recovered.tracks[0].name, name);
            assert!(recovered.modified);
        }
        assert_eq!(newest(&store), None);
        let _ = std::fs::remove_dir_all(&folder);
    }
}
