//! The apps as the Suite app lists them: what the platform offers beside what is installed.

use suite_native::updates::{Change, Check, Listed, Updater};

use super::folders::{Folders, is_app_id};
use super::library::Library;

/// Where an app stands on this computer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Standing {
    /// It runs in the browser.
    Browser,
    /// A desktop app that can be installed.
    Available,
    /// Installed, and the newest version the platform offers.
    Installed,
    /// Installed, and the platform offers a newer version.
    Outdated,
    /// A desktop app the Suite app cannot install here: it has no download for this system, or
    /// none the Suite app can verify. Its page on the platform has what there is.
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
    /// The version on this computer, when the app is installed and says which it is.
    pub installed: Option<String>,
    /// The version the platform offers.
    pub version: Option<String>,
    /// The size in bytes of the download for this system, or 0.
    pub size: u64,
    /// The latest versions with what each added and fixed, newest first.
    pub changes: Vec<Change>,
    pub listed: Option<Listed>,
}

fn standing(listed: &Listed, library: &Library, folders: &Folders) -> Standing {
    if !listed.desktop() {
        return Standing::Browser;
    }
    let kept = library.get(&listed.id);
    let version = kept.and_then(|app| app.version.as_deref());
    let updater = Updater::managing(&listed.id, &folders.app_file(&listed.id), version);
    let offered = matches!(updater.offer(listed), Check::Available(update) if update.installable());
    match (kept.is_some(), offered) {
        (true, true) => Standing::Outdated,
        (true, false) => Standing::Installed,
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
        .map(|app| Row {
            id: app.id.clone(),
            name: app.name.clone(),
            description: app.description.clone(),
            project: app.project.clone(),
            standing: standing(app, library, folders),
            installed: library.get(&app.id).and_then(|kept| kept.version.clone()),
            version: app.version.clone(),
            size: app.size,
            changes: app.changes.clone(),
            listed: Some(app.clone()),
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
            installed: kept.version.clone(),
            version: None,
            size: 0,
            changes: Vec::new(),
            listed: None,
        });
    }
    rows
}
