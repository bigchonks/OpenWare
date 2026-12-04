//! The apps as the Openware app lists them: what the platform offers beside what is installed.

use openware_native::updates::{Change, Check, Listed, Updater};

use super::folders::{Folders, is_app_id};
use super::library::Library;

/// Where an app stands on this computer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Standing {
    /// A browser app that is not installed: it opens in the browser. One with a desktop version
    /// for this computer can be installed beside.
    Browser,
    /// A desktop app that can be installed.
    Available,
    /// Installed, and the newest version the platform offers.
    Installed,
    /// Installed, and the platform offers a newer version.
    Outdated,
    /// A desktop app the Openware app cannot install here: it has no download for this system, or
    /// none the Openware app can verify. Its page on the platform has what there is.
    Elsewhere,
    /// Installed, and no longer offered by the platform.
    Withdrawn,
}

impl Standing {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Browser => "browser",
            Self::Available => "available",
            Self::Installed => "installed",
            Self::Outdated => "update",
            Self::Elsewhere => "elsewhere",
            Self::Withdrawn => "withdrawn",
        }
    }

    /// Whether the app's program is on this computer.
    pub fn on_disk(self) -> bool {
        matches!(self, Self::Installed | Self::Outdated | Self::Withdrawn)
    }
}

#[derive(Clone, Debug)]
pub struct Row {
    pub id: String,
    pub name: String,
    pub description: String,
    pub project: String,
    pub standing: Standing,
    /// Whether the app runs in the browser. Its desktop version, where it has one, is the same
    /// app in a window of its own, which works without a connection.
    pub browser: bool,
    /// The version on this computer, when the app is installed and says which it is.
    pub installed: Option<String>,
    /// The version of the app the platform offers.
    pub version: Option<String>,
    /// Whether the platform offers a download the Openware app can install here: one for this
    /// system that the owner signed, of a newer version than the installed one.
    pub offered: bool,
    /// The size in bytes of the download for this system, or 0.
    pub size: u64,
    /// The latest versions with what each added and fixed, newest first.
    pub changes: Vec<Change>,
    pub listed: Option<Listed>,
}

impl Row {
    /// Whether a browser app that is not installed can be installed as a desktop app here.
    pub fn installable(&self) -> bool {
        self.standing == Standing::Browser && self.offered
    }
}

/// Whether the platform offers a download of the app that the Openware app can install here.
fn offered(listed: &Listed, library: &Library, folders: &Folders) -> bool {
    let version = library
        .get(&listed.id)
        .and_then(|app| app.version.as_deref());
    let updater = Updater::managing(&listed.id, &folders.app_file(&listed.id), version);
    matches!(updater.offer(listed), Check::Available(update) if update.installable())
}

/// Where an app stands. A browser app stays one until it is installed, also where its desktop
/// version cannot be installed.
fn standing(installed: bool, offered: bool, browser: bool) -> Standing {
    match (installed, offered) {
        (true, true) => Standing::Outdated,
        (true, false) => Standing::Installed,
        (false, _) if browser => Standing::Browser,
        (false, true) => Standing::Available,
        (false, false) => Standing::Elsewhere,
    }
}

/// Every app of the catalog in the platform's order, then the installed apps the catalog does
/// not list. Without a catalog, as before the first answer and while the platform cannot be
/// reached, the installed apps alone, which still open.
pub fn rows(catalog: Option<&[Listed]>, library: &Library, folders: &Folders) -> Vec<Row> {
    let listed = catalog.unwrap_or_default().iter();
    let mut rows: Vec<Row> = listed
        .filter(|app| is_app_id(&app.id))
        .map(|app| {
            let kept = library.get(&app.id);
            let offered = offered(app, library, folders);
            let browser = app.open.is_some();
            Row {
                id: app.id.clone(),
                name: app.name.clone(),
                description: app.description.clone(),
                project: app.project.clone(),
                standing: standing(kept.is_some(), offered, browser),
                browser,
                installed: kept.and_then(|kept| kept.version.clone()),
                version: app.version.clone(),
                offered,
                size: app.size,
                changes: app.changes.clone(),
                listed: Some(app.clone()),
            }
        })
        .collect();
    for (id, kept) in library.iter() {
        if rows.iter().any(|row| &row.id == id) {
            continue;
        }
        rows.push(Row {
            id: id.clone(),
            name: kept.name.clone(),
            description: String::new(),
            project: id.clone(),
            standing: [Standing::Withdrawn, Standing::Installed][usize::from(catalog.is_none())],
            browser: kept.window,
            installed: kept.version.clone(),
            version: None,
            offered: false,
            size: 0,
            changes: Vec::new(),
            listed: None,
        });
    }
    rows
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;
    use crate::model::library::Installed;

    fn folders(name: &str) -> Folders {
        let root =
            std::env::temp_dir().join(format!("openware-rows-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        Folders {
            state: root.join("state"),
            apps: root.join("apps"),
            menu: root.join("menu"),
        }
    }

    /// A library in which the desktop version of `id` is installed at `version`.
    fn installed(folders: &Folders, id: &str, version: Option<&str>) -> Library {
        let file: PathBuf = folders.app_file(id);
        std::fs::create_dir_all(folders.app_folder(id)).unwrap();
        std::fs::write(&file, b"program").unwrap();
        let mut app = Installed::of(&file, "PDF toolkit", version.map(str::to_owned)).unwrap();
        app.window = true;
        let mut library = Library::load(&folders.state);
        library.set(id, app).unwrap();
        library
    }

    #[test]
    fn a_browser_app_stays_one_until_it_is_installed() {
        let stands = |installed, offered| standing(installed, offered, true);
        assert_eq!(stands(false, false), Standing::Browser);
        assert_eq!(stands(false, true), Standing::Browser);
        assert_eq!(stands(true, false), Standing::Installed);
        assert_eq!(stands(true, true), Standing::Outdated);
        let desktop = |installed, offered| standing(installed, offered, false);
        assert_eq!(desktop(false, false), Standing::Elsewhere);
        assert_eq!(desktop(false, true), Standing::Available);
        assert_eq!(desktop(true, false), Standing::Installed);
        assert_eq!(desktop(true, true), Standing::Outdated);
    }

    #[test]
    fn an_installed_desktop_version_is_still_a_browser_app_without_the_platform() {
        let folders = folders("offline");
        let library = installed(&folders, "pdf-toolkit", Some("0.1.2"));
        let offline = rows(None, &library, &folders);
        assert_eq!(offline.len(), 1);
        let row = &offline[0];
        assert!(row.browser && row.standing == Standing::Installed);
        assert_eq!(row.installed.as_deref(), Some("0.1.2"));
        assert!(!row.installable() && !row.offered);

        let withdrawn = rows(Some(&[]), &library, &folders);
        assert_eq!(withdrawn[0].standing, Standing::Withdrawn);
        assert!(withdrawn[0].browser);
        std::fs::remove_dir_all(folders.apps.parent().unwrap()).unwrap();
    }
}
