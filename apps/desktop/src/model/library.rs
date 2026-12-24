//! The apps the Openware app has installed, kept in a file between sessions.

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde_json::{Map, Value, json};

use super::folders::{Folders, is_app_id};

const FILE: &str = "installed.json";

/// An installed app, as it was when the Openware app last looked.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Installed {
    pub name: String,
    /// The version of the program on disk. None when it could not be told.
    pub version: Option<String>,
    /// The program's size and when it last changed, which show that the app updated itself.
    pub size: u64,
    pub modified: u64,
    /// The file name of the app's entry in the application menu, when it has one.
    pub shortcut: Option<String>,
    /// Whether the program is the window that shows a browser app.
    pub window: bool,
}

impl Installed {
    /// A record of the program at `file`, as it is now.
    pub fn of(file: &Path, name: &str, version: Option<String>) -> io::Result<Self> {
        let (size, modified) = stamp(file)?;
        Ok(Self {
            name: name.to_owned(),
            version,
            size,
            modified,
            shortcut: None,
            window: false,
        })
    }
}

/// A file's size and the second it last changed.
fn stamp(file: &Path) -> io::Result<(u64, u64)> {
    let facts = std::fs::metadata(file)?;
    let changed = facts.modified()?.duration_since(UNIX_EPOCH);
    Ok((facts.len(), changed.map_or(0, |since| since.as_secs())))
}

/// Writes all of `text` to `file` or none of it: a reader never sees half a file.
pub(crate) fn write_whole(file: &Path, text: impl AsRef<[u8]>) -> io::Result<()> {
    if let Some(folder) = file.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let mut name = file.file_name().unwrap_or_default().to_owned();
    name.push(format!(".{}", std::process::id()));
    let scratch = file.with_file_name(name);
    std::fs::write(&scratch, text)?;
    std::fs::rename(&scratch, file).inspect_err(|_| {
        let _ = std::fs::remove_file(&scratch);
    })
}

#[derive(Clone, Debug, Default)]
pub struct Library {
    file: PathBuf,
    apps: BTreeMap<String, Installed>,
}

fn read(entry: &Value) -> Option<Installed> {
    let text = |name: &str| entry.get(name).and_then(Value::as_str).map(str::to_owned);
    let number = |name: &str| entry.get(name).and_then(Value::as_u64);
    Some(Installed {
        name: text("name")?,
        version: text("version"),
        size: number("size")?,
        modified: number("modified")?,
        shortcut: text("shortcut"),
        window: entry
            .get("window")
            .and_then(Value::as_bool)
            .unwrap_or(false),
    })
}

fn written(app: &Installed) -> Value {
    json!({
        "name": app.name,
        "version": app.version,
        "size": app.size,
        "modified": app.modified,
        "shortcut": app.shortcut,
        "window": app.window,
    })
}

impl Library {
    /// The list kept in `state`. A file that is missing or cannot be read gives an empty list.
    pub fn load(state: &Path) -> Self {
        let file = state.join(FILE);
        let kept: Value = std::fs::read_to_string(&file)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        let listed = kept.get("apps").and_then(Value::as_object);
        let apps = listed
            .into_iter()
            .flatten()
            .filter(|(id, _)| is_app_id(id))
            .filter_map(|(id, entry)| Some((id.clone(), read(entry)?)))
            .collect();
        Self { file, apps }
    }

    pub fn get(&self, id: &str) -> Option<&Installed> {
        self.apps.get(id)
    }

    pub fn iter(&self) -> impl Iterator<Item = (&String, &Installed)> {
        self.apps.iter()
    }

    pub fn is_empty(&self) -> bool {
        self.apps.is_empty()
    }

    pub fn set(&mut self, id: &str, app: Installed) -> io::Result<()> {
        self.apps.insert(id.to_owned(), app);
        self.save()
    }

    pub fn remove(&mut self, id: &str) -> io::Result<()> {
        self.apps.remove(id);
        self.save()
    }

    fn save(&self) -> io::Result<()> {
        let apps: Map<String, Value> = self
            .apps
            .iter()
            .map(|(id, app)| (id.clone(), written(app)))
            .collect();
        write_whole(&self.file, json!({ "apps": apps }).to_string())
    }

    /// Brings the list in line with the apps folder and returns the apps whose program changed
    /// since the Openware app last looked: each has updated itself, so its version is no longer
    /// known until [`Library::learn`] is told what the program says. An app whose program is
    /// gone, because the person removed its folder, leaves the list.
    pub fn reconcile(&mut self, folders: &Folders) -> Vec<String> {
        let mut changed = Vec::new();
        let before = self.apps.len();
        for id in self.apps.keys().cloned().collect::<Vec<_>>() {
            let Ok((size, modified)) = stamp(&folders.app_file(&id)) else {
                self.apps.remove(&id);
                continue;
            };
            let Some(app) = self.apps.get_mut(&id) else {
                continue;
            };
            if (app.size, app.modified) != (size, modified) {
                (app.size, app.modified) = (size, modified);
                app.version = None;
                changed.push(id);
            }
        }
        if !changed.is_empty() || self.apps.len() != before {
            let _ = self.save();
        }
        changed
    }

    /// Notes the version an installed app said it is.
    pub fn learn(&mut self, id: &str, version: Option<String>) {
        if let Some(app) = self.apps.get_mut(id)
            && app.version != version
        {
            app.version = version;
            let _ = self.save();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folders(name: &str) -> Folders {
        let root =
            std::env::temp_dir().join(format!("openware-library-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        Folders {
            state: root.join("state"),
            apps: root.join("apps"),
            menu: root.join("menu"),
        }
    }

    fn put(folders: &Folders, id: &str, bytes: &[u8]) -> PathBuf {
        let file = folders.app_file(id);
        std::fs::create_dir_all(folders.app_folder(id)).unwrap();
        std::fs::write(&file, bytes).unwrap();
        file
    }

    #[test]
    fn the_list_is_kept_between_sessions() {
        let folders = folders("kept");
        let file = put(&folders, "wave-editor", b"program");
        let mut library = Library::load(&folders.state);
        assert!(library.is_empty());
        let mut app = Installed::of(&file, "Wave editor", Some("0.2.1".to_owned())).unwrap();
        app.shortcut = Some("openware-wave-editor.desktop".to_owned());
        app.window = true;
        library.set("wave-editor", app.clone()).unwrap();
        let again = Library::load(&folders.state);
        assert_eq!(again.get("wave-editor"), Some(&app));
        assert_eq!(app.size, 7);
        library.remove("wave-editor").unwrap();
        assert!(Library::load(&folders.state).is_empty());
    }

    #[test]
    fn a_list_that_cannot_be_read_or_names_no_app_id_is_empty() {
        let folders = folders("unreadable");
        std::fs::create_dir_all(&folders.state).unwrap();
        for text in [
            "not json",
            r#"{"apps": []}"#,
            r#"{"apps": {"../x": {"name": "X", "size": 1, "modified": 1}}}"#,
        ] {
            std::fs::write(folders.state.join(FILE), text).unwrap();
            assert!(Library::load(&folders.state).is_empty(), "{text}");
        }
    }

    #[test]
    fn an_app_whose_program_is_gone_leaves_the_list() {
        let folders = folders("gone");
        let file = put(&folders, "wave-editor", b"program");
        let mut library = Library::load(&folders.state);
        let app = Installed::of(&file, "Wave editor", Some("0.2.1".to_owned())).unwrap();
        library.set("wave-editor", app).unwrap();
        assert!(library.reconcile(&folders).is_empty());
        assert!(!library.is_empty());
        std::fs::remove_dir_all(folders.app_folder("wave-editor")).unwrap();
        assert!(library.reconcile(&folders).is_empty());
        assert!(Library::load(&folders.state).is_empty());
    }

    #[test]
    fn an_app_whose_program_changed_has_no_known_version_until_it_is_learned() {
        let folders = folders("changed");
        let file = put(&folders, "wave-editor", b"program");
        let mut library = Library::load(&folders.state);
        let app = Installed::of(&file, "Wave editor", Some("0.2.1".to_owned())).unwrap();
        library.set("wave-editor", app).unwrap();
        std::fs::write(&file, b"a longer program").unwrap();
        assert_eq!(library.reconcile(&folders), ["wave-editor"]);
        let kept = Library::load(&folders.state);
        let now = kept.get("wave-editor").unwrap();
        assert_eq!((now.version.as_deref(), now.size), (None, 16));
        assert!(library.reconcile(&folders).is_empty());
        library.learn("wave-editor", Some("0.2.2".to_owned()));
        let kept = Library::load(&folders.state);
        assert_eq!(
            kept.get("wave-editor").unwrap().version.as_deref(),
            Some("0.2.2")
        );
    }
}
