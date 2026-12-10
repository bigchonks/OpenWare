//! The settings kept between sessions, such as the update channel: one JSON object in the tool's
//! folder of the user's configuration folder. Unit tests keep them in memory for their own thread
//! only, so they never change the settings of the person who runs them.

use crate::shared::json::Json;
use std::{env, fs, path::Path, path::PathBuf};

/// The setting `key` as it was last saved, or None.
pub fn load(key: &str) -> Option<String> {
    saved().get(key)?.as_str().map(str::to_string)
}

/// Saves `value` as the setting `key`, keeping the others. When the file cannot be written the
/// setting lasts for this session only.
pub fn save(key: &str, value: &str) {
    #[cfg(test)]
    KEPT.with_borrow_mut(|kept| set(kept, key, value));
    if let Some(path) = file() {
        write(&path, key, value);
    }
}

/// The settings in the file at `path`: an empty object when it is missing or cannot be read.
pub fn read(path: &Path) -> Json {
    let text = fs::read_to_string(path).unwrap_or_default();
    Json::parse(&text).unwrap_or(Json::Object(Vec::new()))
}

/// Saves `value` as the setting `key` in the file at `path`, keeping the others.
pub fn write(path: &Path, key: &str, value: &str) {
    let mut settings = read(path);
    set(&mut settings, key, value);
    let saved = path
        .parent()
        .map_or(Ok(()), fs::create_dir_all)
        .and_then(|()| fs::write(path, settings.to_string()));
    if let Err(error) = saved {
        eprintln!("The settings cannot be saved: {error}");
    }
}

/// Sets `key` to `value` in `settings`, keeping the others.
fn set(settings: &mut Json, key: &str, value: &str) {
    if !matches!(settings, Json::Object(_)) {
        *settings = Json::Object(Vec::new());
    }
    if let Json::Object(members) = settings {
        members.retain(|(name, _)| name != key);
        members.push((key.to_string(), value.into()));
    }
}

#[cfg(test)]
thread_local! {
    /// The settings a unit test keeps, for its own thread only.
    static KEPT: std::cell::RefCell<Json> = const { std::cell::RefCell::new(Json::Null) };
}

/// The settings as they were last saved.
#[cfg(not(test))]
fn saved() -> Json {
    file().map_or(Json::Null, |path| read(&path))
}

/// The settings this unit test's thread saved.
#[cfg(test)]
fn saved() -> Json {
    KEPT.with_borrow(Clone::clone)
}

/// The settings file, or None in unit tests.
pub fn file() -> Option<PathBuf> {
    let folder = config_folder().filter(|_| !cfg!(test))?;
    Some(folder.join("audio-editor-native").join("settings.json"))
}

/// The user's configuration folder: XDG_CONFIG_HOME, or else ~/.config.
#[cfg(not(windows))]
fn config_folder() -> Option<PathBuf> {
    let home = || env::var_os("HOME").map(|home| PathBuf::from(home).join(".config"));
    env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(home)
}

/// The user's roaming application data folder.
#[cfg(windows)]
fn config_folder() -> Option<PathBuf> {
    env::var_os("APPDATA").map(PathBuf::from)
}
