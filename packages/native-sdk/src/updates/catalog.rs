//! The catalog the platform serves at `<site>/releases/apps.json`: every app of a release.

use serde_json::Value;

use super::feed::{self, Feed, bad, list, text};
use super::{Change, UpdateError};

/// An app the platform lists: a desktop app with its downloads, or a browser app with the
/// address it opens at. A browser app with a desktop version has both.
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
    /// Where a browser app opens. An app that only runs on the computer has none.
    pub open: Option<String>,
    /// The systems the app has a download for, such as `windows`. Empty for an app that only
    /// runs in the browser.
    pub systems: Vec<String>,
    /// The size in bytes of the download for this system, or 0 when there is none.
    pub size: u64,
    /// The file name extensions the app opens when another app hands it a file, such as `.wav`.
    /// Empty for an app that takes none.
    pub opens: Vec<String>,
    pub(super) feed: Feed,
    /// Whether the catalog came over plain HTTP from a site on this computer.
    pub(super) local_site: bool,
}

impl Listed {
    /// Whether the app runs on the computer: it has downloads. With `open` too, it is a browser
    /// app whose downloads are its desktop version.
    pub fn desktop(&self) -> bool {
        !self.systems.is_empty()
    }

    /// Whether the app has a download for the system this program runs on.
    pub fn for_this_system(&self) -> bool {
        self.systems.iter().any(|os| os == std::env::consts::OS) && self.size > 0
    }
}

/// Whether `text` is a file name extension as a tool's manifest writes it: a dot, then one to
/// ten lower-case letters and digits.
fn is_extension(text: &str) -> bool {
    let plain = |byte: u8| byte.is_ascii_lowercase() || byte.is_ascii_digit();
    text.strip_prefix('.')
        .is_some_and(|rest| (1..=10).contains(&rest.len()) && rest.bytes().all(plain))
}

/// The extensions an entry says its app opens, each once. An entry that is no extension is
/// left out.
fn opens(value: &Value) -> Vec<String> {
    let mut found: Vec<String> = Vec::new();
    for entry in list(value, "opens") {
        if let Some(extension) = entry.as_str().filter(|text| is_extension(text))
            && !found.iter().any(|known| known == extension)
        {
            found.push(extension.to_owned());
        }
    }
    found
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
        opens: opens(value),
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn app(opens: Value) -> Value {
        json!({"id": "audio-editor", "name": "Audio editor", "version": "0.1.2",
            "page": "https://openware.example/apps/audio-editor", "opens": opens})
    }

    #[test]
    fn an_app_lists_the_extensions_it_opens() {
        let listed = listed(&app(json!([".wav", ".mp3", ".flac"])), false).unwrap();
        assert_eq!(listed.opens, [".wav", ".mp3", ".flac"]);
    }

    #[test]
    fn an_app_without_the_list_or_with_a_wrong_one_opens_nothing() {
        let mut none = app(json!([]));
        none.as_object_mut().unwrap().remove("opens");
        assert!(listed(&none, false).unwrap().opens.is_empty());
        for wrong in [json!(".wav"), json!({"a": 1}), json!(null), json!([])] {
            assert!(listed(&app(wrong), false).unwrap().opens.is_empty());
        }
    }

    #[test]
    fn entries_that_are_no_extensions_are_dropped_and_each_is_kept_once() {
        let given = json!([
            ".wav",
            "wav",
            ".WAV",
            ".",
            "",
            ".a b",
            "../x",
            ".toolongextension",
            7,
            ".wav",
            ".mp3"
        ]);
        assert_eq!(listed(&app(given), false).unwrap().opens, [".wav", ".mp3"]);
    }

    #[test]
    fn a_catalog_carries_each_app_s_list() {
        let body = json!({"apps": [app(json!([".wav"])), app(json!([]))]}).to_string();
        let apps = parse(&body, false).unwrap();
        assert_eq!(apps.len(), 2);
        assert_eq!(apps[0].opens, [".wav"]);
        assert!(apps[1].opens.is_empty());
    }
}
