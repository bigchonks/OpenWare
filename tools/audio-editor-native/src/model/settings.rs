//! The settings kept between sessions, such as the update channel: one JSON object in the store the
//! platform keeps for the tool. Unit tests keep them in memory for their own thread only, so they
//! never change the settings of the person who runs them.

use crate::model::tool::TOOL;
use crate::shared::json::Json;
use openware_native::store::Store;

/// The name the settings are kept under in the store.
const FILE: &str = "settings.json";

/// The setting `key` as it was last saved, or None.
pub fn load(key: &str) -> Option<String> {
    saved().get(key)?.as_str().map(str::to_string)
}

/// Saves `value` as the setting `key`, keeping the others. When they cannot be kept the setting
/// lasts for this session only.
pub fn save(key: &str, value: &str) {
    #[cfg(test)]
    KEPT.with_borrow_mut(|kept| set(kept, key, value));
    if let Some(store) = store() {
        write(&store, key, value);
    }
}

/// The settings in `store`: an empty object when there are none or they cannot be read.
pub fn read(store: &Store) -> Json {
    let text = store.read(FILE).unwrap_or_default();
    Json::parse(&String::from_utf8_lossy(&text)).unwrap_or(Json::Object(Vec::new()))
}

/// Saves `value` as the setting `key` in `store`, keeping the others.
pub fn write(store: &Store, key: &str, value: &str) {
    let mut settings = read(store);
    set(&mut settings, key, value);
    if let Err(error) = store.write(FILE, settings.to_string().as_bytes()) {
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
    store().map_or(Json::Null, |store| read(&store))
}

/// The settings this unit test's thread saved.
#[cfg(test)]
fn saved() -> Json {
    KEPT.with_borrow(Clone::clone)
}

/// What the tool keeps between sessions, or None in unit tests.
pub fn store() -> Option<Store> {
    (!cfg!(test)).then(|| Store::of(TOOL))
}
