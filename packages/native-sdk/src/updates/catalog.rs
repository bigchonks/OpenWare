//! The catalog the platform serves at `<site>/releases/apps.json`: every app of a release.

use serde_json::Value;

use super::feed::{self, Feed, bad, list, text};
use super::{Change, UpdateError};

/// An app the platform lists: a desktop app with its downloads, or a browser app with the
/// address it opens at.
#[derive(Clone, Debug)]
pub struct Listed {
    pub id: String,
    pub name: String,
    pub description: String,
    /// The project the app belongs to, which groups apps and decides an app tile's colour.
    pub project: String,
    /// The version the platform offers, where the release names one.
    pub version: Option<String>,
    /// The latest versions with what each added and fixed, newest first.
    pub changes: Vec<Change>,
    /// The app's page on the platform.
    pub page: String,
    /// Where a browser app opens. A desktop app has none.
    pub open: Option<String>,
    /// The systems a desktop app has a download for, such as `windows`. Empty for a browser app.
    pub systems: Vec<String>,
    /// The size in bytes of the download for this system, or 0 when there is none.
    pub size: u64,
    pub(super) feed: Feed,
    /// Whether the catalog came over plain HTTP from a site on this computer.
    pub(super) local_site: bool,
}

impl Listed {
    /// Whether the app runs on the computer: it has downloads. Any other app opens in the browser.
    pub fn desktop(&self) -> bool {
        !self.systems.is_empty()
    }

    /// Whether a desktop app has a download for the system this program runs on.
    pub fn for_this_system(&self) -> bool {
        self.systems.iter().any(|os| os == std::env::consts::OS) && self.size > 0
    }
}

fn listed(value: &Value, local_site: bool) -> Result<Listed, UpdateError> {
    let feed = feed::from_value(value)?;
    let id = text(value, "id").ok_or_else(|| bad("an app has no id"))?;
    let here = feed.downloads.iter().find(|download| {
        download.os == std::env::consts::OS && download.arch == std::env::consts::ARCH
    });
    let mut systems: Vec<String> = feed.downloads.iter().map(|d| d.os.clone()).collect();
    systems.dedup();
    Ok(Listed {
        name: text(value, "name").unwrap_or_else(|| id.clone()),
        id,
        description: text(value, "description").unwrap_or_default(),
        project: text(value, "project").unwrap_or_default(),
        version: feed.version.clone(),
        changes: feed.changes.clone(),
        page: feed.page.clone(),
        open: text(value, "open").filter(|address| !address.is_empty()),
        systems,
        size: here.map_or(0, |download| download.size),
        feed,
        local_site,
    })
}

/// The apps a catalog lists. An app whose entry cannot be read is left out, so one bad entry
/// does not hide the others; a catalog that is not one is a problem.
pub(super) fn parse(body: &str, local_site: bool) -> Result<Vec<Listed>, UpdateError> {
    let value: Value = serde_json::from_str(body).map_err(|_| bad("it is not JSON"))?;
    if !value.get("apps").is_some_and(Value::is_array) {
        return Err(bad("it lists no apps"));
    }
    Ok(list(&value, "apps")
        .iter()
        .filter_map(|app| listed(app, local_site).ok())
        .collect())
}
