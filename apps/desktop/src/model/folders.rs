//! Where the Openware app keeps things on the person's computer. Nothing needs administrator rights.

use std::path::PathBuf;

/// The longest id the platform gives an app.
const LONGEST_ID: usize = 40;

#[derive(Clone, Debug)]
pub struct Folders {
    /// The Openware app's own settings and its list of installed apps.
    pub state: PathBuf,
    /// One folder for each installed app, named by the app's id.
    pub apps: PathBuf,
    /// Where the system looks for the entries of its application menu.
    pub menu: PathBuf,
}

fn var(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

/// Where the system looks for the entries of its application menu.
#[cfg(windows)]
fn menu() -> PathBuf {
    let local = var("LOCALAPPDATA").unwrap_or_else(std::env::temp_dir);
    let roaming = var("APPDATA").unwrap_or(local);
    roaming.join("Microsoft/Windows/Start Menu/Programs/Openware")
}

#[cfg(not(windows))]
fn menu() -> PathBuf {
    let data = var("XDG_DATA_HOME")
        .or_else(|| var("HOME").map(|home| home.join(".local/share")))
        .unwrap_or_else(std::env::temp_dir);
    data.join("applications")
}

impl Folders {
    /// The person's own folders. `OPENWARE_APPS_HOME` and `OPENWARE_MENU_HOME` name others for the
    /// apps and the menu entries, and `OPENWARE_AGENT_HOME` for the settings, as for every native
    /// tool.
    pub fn of_person() -> Self {
        Self {
            state: openware_native::agent::live::home(crate::ID),
            // Every app looks for the installed apps there when it has a file for one of them.
            apps: openware_native::handoff::apps_folder(),
            menu: var("OPENWARE_MENU_HOME").unwrap_or_else(menu),
        }
    }

    /// The folder an installed app has to itself.
    pub fn app_folder(&self, id: &str) -> PathBuf {
        self.apps.join(id)
    }

    /// Where an installed app's program is.
    pub fn app_file(&self, id: &str) -> PathBuf {
        let name = format!("{id}{}", std::env::consts::EXE_SUFFIX);
        self.app_folder(id).join(name)
    }
}

/// Whether `id` is an id the platform gives an app. Only such an id names a folder: a catalog
/// cannot make the Openware app write outside its apps folder.
pub fn is_app_id(id: &str) -> bool {
    let plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    id.len() <= LONGEST_ID
        && id.starts_with(|c: char| c.is_ascii_lowercase())
        && id.chars().all(plain)
        && !id.ends_with('-')
        && !id.contains("--")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_platform_id_names_a_folder() {
        for id in ["audio-editor-native", "pdf2", "a"] {
            assert!(is_app_id(id), "{id}");
        }
        for id in [
            "",
            "..",
            "../x",
            "a/b",
            "A",
            "9a",
            "a.b",
            "a\\b",
            "-a",
            "a-",
            "a--b",
            &"a".repeat(41),
        ] {
            assert!(!is_app_id(id), "{id}");
        }
    }

    #[test]
    fn an_app_has_a_folder_of_its_own_with_its_program_in_it() {
        let folders = Folders {
            state: PathBuf::from("/state"),
            apps: PathBuf::from("/apps"),
            menu: PathBuf::from("/menu"),
        };
        let file = folders.app_file("wave-editor");
        assert_eq!(
            file.parent(),
            Some(folders.app_folder("wave-editor").as_path())
        );
        assert!(
            file.file_name()
                .is_some_and(|name| name.to_string_lossy().starts_with("wave-editor"))
        );
    }
}
